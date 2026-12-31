import { spawn } from 'node:child_process';
import { isAbsolute } from 'node:path';
import { NativeError } from './store.js';

const FLAGS = ['--input-format', '--output-format', '--mode', '--settings', '--sandbox', '--disable-slash-commands', '--no-server'];
const LIMIT = 4 * 1024 * 1024;
const object = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const identifier = (value: unknown): value is string => typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(value);

/** Public CLI contract: https://antigravity.google/docs/cli/headless/
 * A fresh, brief-only analysis conversation. Strict headless permissions cannot
 * approve tools, including reads. No resume, project selection or profile writes.
 */
export async function checkAntigravity(cwd: string): Promise<void> {
  const help = await execute(cwd, ['--help'], undefined, 10_000);
  if (FLAGS.some(flag => !new RegExp(`(?:^|\\s)${flag}(?:\\s|=|$)`).test(help))) {
    throw new NativeError('antigravity-unsupported', 'Installed agy lacks the required headless flags. Update Antigravity CLI; no task was dispatched.');
  }
}

export async function runAntigravityWorker(input: { cwd: string; prompt: string }): Promise<{ threadId: string; text: string }> {
  if (!isAbsolute(input.cwd) || /[\r\n\0]/.test(input.cwd) || !input.prompt.trim() || input.prompt.includes('\0')
    || Buffer.byteLength(input.prompt) > 1024 * 1024) throw new NativeError('usage', 'Invalid Antigravity worker input.');
  const output = await execute(input.cwd, [
    '--input-format', 'stream-json', '--output-format', 'stream-json', '--mode', 'plan',
    '--sandbox', '--no-server', '--disable-slash-commands',
    '--settings', JSON.stringify({ toolPermission: 'strict', allowNonWorkspaceAccess: false }),
  ], JSON.stringify({ event: 'user', message: { content: input.prompt } }) + '\n', 30 * 60_000);
  let threadId: string | undefined;
  let text: string | undefined;
  try {
    for (const line of output.split('\n').filter(line => line.trim())) {
      const event: unknown = JSON.parse(line);
      if (!object(event) || typeof event.event !== 'string' || text !== undefined) throw new Error();
      if (event.event === 'init') {
        // Strict is enforced by --settings. The public stream example reports
        // request-review; do not infer an undocumented one-to-one mapping.
        // Explicitly permissive or unknown presets are nevertheless refused.
        if (threadId || !identifier(event.conversation_id) || !object(event.init)
          || event.init.cwd !== input.cwd || !['strict', 'request-review'].includes(String(event.init.permission_mode))) throw new Error();
        threadId = event.conversation_id;
      } else if (event.event === 'result') {
        const result = event.result;
        if (!object(result) || !threadId || result.conversation_id !== threadId
          || result.status !== 'SUCCESS' || result.error || result.num_turns !== 1
          || typeof result.response !== 'string' || !result.response.trim()
          || Buffer.byteLength(result.response) > 64 * 1024) throw new Error();
        text = result.response;
      } else if (event.event === 'step_update') {
        if (!threadId || !object(event.step_update) || event.step_update.conversation_id !== threadId) throw new Error();
      } else throw new Error();
    }
    if (!threadId || text === undefined) throw new Error();
  } catch {
    throw new NativeError('antigravity-incomplete', 'Antigravity did not confirm one completed conversation in the saved workspace. Reconcile this task before retrying; no replacement was started.');
  }
  return { threadId, text };
}

/** Shell-free, bounded process IO. Provider diagnostics never reach the caller. */
function execute(cwd: string, args: string[], input: string | undefined, timeout: number): Promise<string> {
  return new Promise((resolve, reject) => {
    let child: ReturnType<typeof spawn>;
    try { child = spawn('agy', args, { cwd, shell: false, detached: process.platform !== 'win32', stdio: ['pipe', 'pipe', 'pipe'] }); }
    catch { reject(new NativeError('antigravity-unavailable', 'Could not start agy. Install Antigravity CLI and sign in separately. No fallback was attempted.')); return; }
    let settled = false;
    let closed = false;
    let bytes = 0;
    const chunks: Buffer[] = [];
    const timer = setTimeout(() => stop('antigravity-timeout', 'Antigravity timed out. Execution may have taken effect; do not redispatch.'), timeout);
    const interrupted = () => stop('antigravity-interrupted', 'Antigravity was interrupted. Execution may have taken effect; do not redispatch.');
    process.once('SIGINT', interrupted); process.once('SIGTERM', interrupted);
    function cleanup() {
      clearTimeout(timer);
      process.removeListener('SIGINT', interrupted); process.removeListener('SIGTERM', interrupted);
    }
    function stop(code: string, message: string) {
      if (settled) return;
      settled = true; cleanup();
      if (!closed) {
        try {
          if (process.platform !== 'win32' && child.pid) process.kill(-child.pid, 'SIGKILL');
          else child.kill('SIGKILL');
        } catch { try { child.kill('SIGKILL'); } catch { /* Already exited. */ } }
      }
      child.stdin?.destroy(); child.stdout?.destroy(); child.stderr?.destroy();
      reject(new NativeError(code, message));
    }
    child.on('error', (error: NodeJS.ErrnoException) => stop(!child.pid && ['ENOENT', 'EACCES'].includes(error.code ?? '') ? 'antigravity-unavailable' : 'antigravity-failed',
      'Could not run agy. Install Antigravity CLI and sign in separately; inspect the saved task before retrying. No fallback was attempted.'));
    child.stdin!.on('error', () => stop('antigravity-input-failed', 'Could not send the Antigravity brief. Do not redispatch an uncertain task.'));
    for (const stream of [child.stdout!, child.stderr!]) {
      stream.on('error', () => stop('antigravity-output-failed', 'Could not read Antigravity output. Do not redispatch an uncertain task.'));
      stream.on('data', (chunk: Buffer) => {
        if (settled) return;
        bytes += chunk.length;
        if (bytes > LIMIT) { stop('antigravity-output-limit', 'Antigravity output exceeded the limit. Do not redispatch an uncertain task.'); return; }
        // Go-style --help is written to stderr. Only the non-executing help
        // probe combines streams; a task's diagnostics are never its result.
        if (stream === child.stdout || input === undefined) chunks.push(Buffer.from(chunk));
      });
    }
    child.on('close', (code, signal) => {
      closed = true;
      if (settled) return;
      if (code !== 0 || signal) { stop('antigravity-failed', 'Antigravity exited unsuccessfully. Check its installation and sign-in separately; no fallback was attempted.'); return; }
      let output: string;
      try { output = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)); }
      catch { stop('antigravity-incomplete', 'Antigravity returned invalid UTF-8. Do not redispatch an uncertain task.'); return; }
      settled = true; cleanup(); resolve(output);
    });
    child.stdin!.end(input);
  });
}
