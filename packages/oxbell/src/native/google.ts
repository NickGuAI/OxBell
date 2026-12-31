import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { oxbellHome } from '../artifacts/record.js';
import { BUILT_AGAINST, createGwscli, fail, gwscliVersion, signedInProfile, type GoogleResult, type Gwscli } from '../google/gwscli.js';
import { managedFolderStore } from '../google/managedFolder.js';
import { hubStore } from '../google/hub.js';
import { googleSetupGuide } from '../google/setupGuide.js';
import { createWorkspace } from '../google/workspace.js';

export const GOOGLE_HELP = `Google setup and diagnostics

  oxbell google setup [--project PROJECT_ID] [--json]
  oxbell google doctor [--account EMAIL] [--file DOCUMENT_ID] [--json]
  oxbell google console [--project PROJECT_ID] [--open]

setup prints Cloud service, OAuth client and consent steps without changing anything.
doctor checks the installed official gwscli version and signed-in account. With a
saved Hub or --file, it reads Docs content and Drive comments but prints no content.
It never posts a test comment or proves that a write or text anchor will succeed.
console prints the manual guide; --open explicitly starts the optional Stagehand
helper. Install @browserbasehq/stagehand@4 in your current directory first.
All account selection, consent, access grants and Cloud settings remain manual.
Complete or resume onboarding with oxbell setup [--credentials FILE].`;

interface Check { name: string; status: 'ok' | 'failed' | 'not-tested'; code?: string; hint?: string }
interface DoctorDependencies {
  profile?: typeof signedInProfile;
  version?: typeof gwscliVersion;
  google?: (account: string) => Gwscli;
}

/** No auth commands, writes, credential reads, or raw Google content in the report. */
export async function googleDoctor(input: { home: string; account?: string; file?: string }, deps: DoctorDependencies = {}) {
  const checks: Check[] = [];
  const add = (name: string, result: GoogleResult<unknown>) => {
    checks.push(result.ok ? { name, status: 'ok' } : { name, status: 'failed', code: result.error.kind, hint: result.error.hint });
    return result.ok;
  };
  const report = (version?: string) => ({ schemaVersion: 1, type: 'google-doctor', ok: checks.every(check => check.status !== 'failed'),
    installedVersion: version ?? null, builtAgainst: BUILT_AGAINST, checks,
    limits: 'Comment creation, replies, visible anchoring and Cloud settings are not verified by this read-only check.' });
  let folder, hub;
  try { folder = await managedFolderStore(input.home).read(); hub = await hubStore(input.home).read(); }
  catch { checks.push({ name: 'saved-selection', status: 'failed', code: 'invalid-record', hint: 'Saved Google records could not be read. Keep them unchanged and repair the saved selection before continuing.' }); return report(); }
  const accounts = [input.account, folder?.account, hub?.account].filter((account): account is string => !!account);
  if (accounts.some(account => account.toLowerCase() !== accounts[0]?.toLowerCase())) {
    add('saved-selection', fail('wrong-account', 'Conflicting saved or requested accounts.'));
    return report();
  }
  const version = await (deps.version ?? gwscliVersion)();
  add('official-cli-version', version);
  if (!version.ok && version.error.kind === 'not-installed') return report();
  const profile = await (deps.profile ?? signedInProfile)();
  if (!add('signed-in-profile', profile) || !profile.ok) return report(version.ok ? version.value : undefined);
  if (accounts[0] && profile.value.emailAddress.toLowerCase() !== accounts[0].toLowerCase()) {
    add('selected-account', fail('wrong-account', 'The signed-in account differs.'));
    return report(version.ok ? version.value : undefined);
  }
  checks.push({ name: 'selected-account', status: 'ok' });
  const source = (deps.google ?? (account => createGwscli({ account })))(accounts[0] ?? profile.value.emailAddress);
  for (const [service, tool] of [['docs', 'update_doc'], ['drive', 'add_comment_reply']] as const) {
    if (source.inspectCommand) add(`${service}-${tool}-discovery`, await source.inspectCommand(service, tool));
    else checks.push({ name: `${service}-${tool}-discovery`, status: 'not-tested' });
  }
  const file = input.file ?? hub?.id;
  if (file) {
    const api = createWorkspace(source);
    add('docs-read', await api.docs.read(file));
    add('drive-comments-read', await api.docs.listComments(file));
  } else checks.push({ name: 'document-comments', status: 'not-tested', hint: 'No saved Hub. Supply --file DOCUMENT_ID for a Google Doc you can access, or finish oxbell setup.' });
  return report(version.ok ? version.value : undefined);
}

export async function handleGoogleCommand(args: readonly string[], io: { print?: (text: string) => void; error?: (text: string) => void; home?: string; dependencies?: DoctorDependencies } = {}): Promise<number> {
  const print = io.print ?? console.log;
  const error = io.error ?? console.error;
  const json = args.includes('--json');
  try {
    const { values, positionals, tokens } = parseArgs({ args: [...args], allowPositionals: true, tokens: true, options: {
      help: { type: 'boolean', short: 'h' }, json: { type: 'boolean' }, project: { type: 'string' },
      account: { type: 'string' }, file: { type: 'string' }, open: { type: 'boolean' },
    } });
    const options = tokens.filter(token => token.kind === 'option').map(token => token.name);
    if (new Set(options).size !== options.length || positionals.length > 1) throw new Error('Invalid arguments. Run oxbell google --help.');
    if (values.help || positionals.length === 0 || positionals[0] === 'help') { print(json ? JSON.stringify({ help: GOOGLE_HELP }) : GOOGLE_HELP); return 0; }
    const action = positionals[0];
    if (!action || !['setup', 'doctor', 'console'].includes(action)
      || (action === 'doctor' && (values.project !== undefined || values.open))
      || (action !== 'doctor' && (values.account !== undefined || values.file !== undefined))
      || (values.open && (action !== 'console' || json))) throw new Error('Invalid arguments. Run oxbell google --help.');
    if (values.account !== undefined && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.account)) throw new Error('--account must be an email address.');
    if (values.file !== undefined && !/^[a-zA-Z0-9_-]+$/.test(values.file)) throw new Error('--file must be a document ID, not a URL.');
    if (action === 'doctor') {
      const result = await googleDoctor({ home: io.home ?? oxbellHome(), account: values.account, file: values.file }, io.dependencies);
      print(json ? JSON.stringify(result) : [
        `gwscli: ${result.installedVersion ?? 'unknown'}; adapter: ${result.builtAgainst}`,
        ...result.checks.map(check => `[${check.status}] ${check.name}${check.code ? ` (${check.code})` : ''}${check.hint ? `: ${check.hint}` : ''}`), result.limits,
      ].join('\n'));
      return result.ok ? 0 : 1;
    }
    const guide = googleSetupGuide(values.project);
    if (!values.open) { print(json ? JSON.stringify({ guide }) : guide); return 0; }
    const helper = fileURLToPath(new URL('../../bin/google-console.mjs', import.meta.url));
    return await new Promise<number>(resolve => {
      const child = spawn(process.execPath, [helper, '--open', ...(values.project ? ['--project', values.project] : [])], { shell: false, stdio: 'inherit' });
      child.once('error', () => { error('The optional console helper could not start. Use oxbell google setup for manual steps.'); resolve(1); });
      child.once('close', code => resolve(code ?? 1));
    });
  } catch {
    const message = 'Invalid Google command or unavailable diagnostics. Run oxbell google --help; use oxbell google setup for the manual path.';
    (json ? print : error)(json ? JSON.stringify({ code: 'usage', error: message }) : message);
    return 2;
  }
}
