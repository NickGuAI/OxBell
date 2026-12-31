import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmod, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { sessionPath, writeSession } from './store.js';

const PM = '00000000-0000-0000-0000-000000000001';
const WORKER = '00000000-0000-0000-0000-000000000003';
const cli = fileURLToPath(new URL('../../bin/oxbell.mjs', import.meta.url));
const brief = 'Analyze these supplied facts: $(touch escaped) `touch escaped` 中文\nNo other evidence.';
let root: string;
let home: string;
let cwd: string;
let bin: string;
let log: string;
let env: NodeJS.ProcessEnv;
let children: ReturnType<typeof spawn>[];

// Real executable fixtures: every CLI process sees only these tools on PATH.
// No provider authentication, runtime, server or real account is consulted.
const fixture = `
const fs = require('node:fs');
const path = require('node:path');
const argv = process.argv.slice(2);
const name = path.basename(process.argv[1]);
const mode = process.env.FIXTURE_MODE;
const emit = value => process.stdout.write(JSON.stringify(value) + '\\n');
const record = extra => fs.appendFileSync(process.env.FIXTURE_LOG, JSON.stringify({name, argv, cwd: process.cwd(), ...extra}) + '\\n');
const id = ${JSON.stringify(WORKER)};
if (name === 'agy') {
  if (argv[0] === '--help') {
    record({op:'help'});
    console.error(mode === 'old-cli' ? '--print' : mode === 'prefix-flags' ? '--input-format --output-format --model --settings --sandbox --disable-slash-commands --no-server' : '--input-format --output-format --mode --settings --sandbox --disable-slash-commands --no-server');
  } else {
    let input = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', chunk => input += chunk);
    process.stdin.on('end', () => {
      record({op:'run', input});
      if (mode === 'hang') { setInterval(() => {}, 1000); return; }
      if (mode === 'exit') { process.stderr.write('synthetic-secret-diagnostic'); process.exit(1); }
      if (mode === 'malformed') { process.stdout.write('not JSON synthetic-secret-diagnostic'); return; }
      if (mode === 'overflow') { process.stdout.write('x'.repeat(4*1024*1024+1)); return; }
      emit({event:'init', conversation_id:id, init:{cwd: mode === 'wrong-cwd' ? '/wrong' : process.cwd(), permission_mode:mode === 'wrong-permissions' ? 'always-proceed' : mode === 'default-header' ? 'request-review' : 'strict'}});
      if (mode === 'incomplete') return;
      const result = {conversation_id: mode === 'wrong-id' ? 'other' : id, status: mode === 'error-result' ? 'ERROR' : mode === 'cancel' ? 'CANCELED' : mode === 'waiting' ? 'WAITING' : 'SUCCESS', response: 'Analysis of supplied facts.', num_turns:mode === 'resumed' ? 2 : 1};
      emit({event:'result',result});
      if (mode === 'duplicate') emit({event:'result',result});
    });
  }
} else if (name === 'happyherd') {
  const op = argv[1];
  record({op, ...(op === 'send' ? {input:fs.readFileSync(argv[4],'utf8'), fileMode:fs.statSync(argv[4]).mode & 511} : {})});
  if (mode === 'hang' && op === 'create') setInterval(() => {}, 1000);
  else if (mode === 'malformed' && op === 'create') process.stdout.write('not JSON synthetic-secret-diagnostic');
  else if (op === 'create') emit({schemaVersion:1,type:'session-created',sessionId:id,machine:{id:'fixture-machine'},path:process.cwd(),settings:{provider:argv[6]}});
  else if (op === 'send') emit({schemaVersion:1,type:'session-message',sessionId:id,messageId:argv[6],success:mode !== 'queued-failure',status:'queued',seq:1});
  else if (op === 'archive') emit({schemaVersion:1,type:'session-archived',sessionId:id,active:false,lifecycleState:'archived'});
  else process.exit(2);
} else if (name === 'codex') {
  record({op:'pm'});
  const rl = require('node:readline').createInterface({input:process.stdin});
  rl.on('line', line => {
    const request = JSON.parse(line);
    if (request.method === 'initialize') emit({id:request.id,result:{}});
    else if (request.method === 'thread/resume') emit({id:request.id,result:{thread:{id:${JSON.stringify(PM)},cwd:process.cwd()}}});
    else if (request.method === 'turn/start') {
      emit({id:request.id,result:{turn:{id:'fixture-turn'}}});
      emit({method:'item/completed',params:{threadId:${JSON.stringify(PM)},turnId:'fixture-turn',item:{id:'answer',type:'agentMessage',text:'PM reviewed the analysis.'}}});
      emit({method:'turn/completed',params:{threadId:${JSON.stringify(PM)},turn:{id:'fixture-turn',status:'completed'}}});
    }
  });
} else process.exit(2);
`;

async function install(name: string) {
  const path = join(bin, name);
  await writeFile(path, `#!${process.execPath}\n${fixture}`); await chmod(path, 0o700);
}
async function calls(): Promise<Array<{ name: string; op: string; argv: string[]; cwd: string; input?: string; fileMode?: number }>> {
  return (await readFile(log, 'utf8').catch(() => '')).trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
}
const folder = () => join(home, 'native', 'happyherd-workers', createHash('sha256').update(JSON.stringify(['project', 'task'])).digest('hex'));
const record = async () => JSON.parse(await readFile(join(folder(), 'worker.json'), 'utf8'));
function run(action: string, via: string, mode = '', extra: string[] = []) {
  const args = ['worker', action, '--via', via, '--project', 'project', '--task', 'task', '--json',
    ...(action === 'start' && via === 'happyherd' ? ['--provider', 'codex'] : []), ...extra];
  return launch(args, mode, action === 'start' ? brief : undefined);
}
function launch(args: string[], mode = '', input?: string) {
  const child = spawn(process.execPath, [cli, ...args], { cwd, env: { ...env, FIXTURE_MODE: mode }, stdio: ['pipe', 'pipe', 'pipe'] });
  children.push(child);
  let stdout = ''; let stderr = '';
  child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8');
  child.stdout.on('data', chunk => stdout += chunk); child.stderr.on('data', chunk => stderr += chunk);
  child.stdin.end(input);
  const done = new Promise<{ code: number | null; value: Record<string, unknown>; stderr: string }>((resolve, reject) => {
    child.on('error', reject);
    child.on('close', code => {
      try { resolve({ code, value: JSON.parse(stdout), stderr }); } catch { reject(new Error(`Fixture CLI returned ${code}: ${stdout}; ${stderr}`)); }
    });
  });
  return { child, done };
}
beforeEach(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), 'oxbell-optional-')));
  home = join(root, 'home'); cwd = join(root, 'work space;$literal'); bin = join(root, 'bin'); log = join(root, 'calls.jsonl'); children = [];
  for (const path of [home, cwd, bin]) await mkdir(path, { mode: 0o700 });
  env = { HOME: home, PATH: bin, OXBELL_HOME_DIR: home, FIXTURE_LOG: log, TMPDIR: root };
  await writeFile(join(home, 'settings.json'), JSON.stringify({resourceGuard:{maxCpuBusyPercent:100,maxMemoryUsedPercent:100}}), {mode:0o600});
  const at = new Date().toISOString();
  await writeSession(home, { schemaVersion:1, role:'pm', projectId:'project', path:cwd, threadId:PM, createdAt:at, updatedAt:at });
  for (const name of ['agy', 'happyherd', 'codex']) await install(name);
});
afterEach(async () => {
  for (const child of children) if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
  await rm(root, {recursive:true,force:true});
});

describe('optional workers through isolated CLI executables', () => {
  it('executes Antigravity once, persists across restarts and delivers to the original PM once', async () => {
    expect((await run('start','antigravity').done).value).toMatchObject({via:'antigravity',status:'ready',sessionId:WORKER});
    const firstCalls = await calls();
    expect(firstCalls.map(call => [call.name,call.op])).toEqual([['agy','help'],['agy','run']]);
    const invocation = firstCalls[1];
    expect(invocation.cwd).toBe(cwd);
    expect(invocation.argv).toEqual(['--input-format','stream-json','--output-format','stream-json','--mode','plan','--sandbox','--no-server','--disable-slash-commands','--settings','{"toolPermission":"strict","allowNonWorkspaceAccess":false}']);
    expect(invocation.argv.join(' ')).not.toContain(brief);
    expect(JSON.parse(invocation.input!).message.content).toContain(brief);
    expect(await readFile(join(cwd,'escaped')).catch(() => undefined)).toBeUndefined();
    expect((await run('start','antigravity').done).value).toMatchObject({status:'ready',reused:true});
    expect((await run('status','antigravity').done).value).toMatchObject({status:'ready',resultAvailable:true,workerResult:'Analysis of supplied facts.'});
    expect(await calls()).toEqual(firstCalls);
    expect((await run('result','antigravity').done).value).toMatchObject({status:'delivered',text:'PM reviewed the analysis.'});
    expect((await run('result','antigravity').done).value.status).toBe('delivered');
    expect((await run('accept','antigravity').done).value.status).toBe('accepted');
    expect((await calls()).map(call=>call.name)).toEqual(['agy','agy','codex']);
    expect(await record()).toMatchObject({via:'antigravity',provider:'antigravity',pmThreadId:PM,path:cwd,sessionId:WORKER});
  }, 20_000);

  it('supports the documented request-review header while requesting strict permissions explicitly', async () => {
    expect((await run('start','antigravity','default-header').done).value.status).toBe('ready');
    expect((await calls())[1].argv).toContain('{"toolPermission":"strict","allowNonWorkspaceAccess":false}');
  });

  it.each(['cancel','waiting','wrong-cwd','wrong-id','wrong-permissions','error-result','resumed','duplicate','incomplete','malformed','exit','overflow'])('holds ambiguous Antigravity output without replay: %s', async mode => {
    const failed = await run('start','antigravity',mode).done;
    expect(failed.code).toBe(1); expect(failed.value.code).toBe('create-uncertain');
    expect(JSON.stringify(failed)).not.toContain('synthetic-secret-diagnostic');
    expect((await run('start','antigravity').done).value.code).toBe('create-uncertain');
    expect((await run('result','antigravity').done).value.code).toBe('create-uncertain');
    expect((await calls()).filter(call=>call.op==='run')).toHaveLength(1);
    expect((await record()).state).toBe('creating');
  }, 15_000);

  it('detects missing or unsupported Antigravity before dispatch without changing the saved PM', async () => {
    const pm = await readFile(sessionPath(home,'project'),'utf8');
    await rm(join(bin,'agy'));
    expect((await run('start','antigravity').done).value.code).toBe('antigravity-unavailable');
    expect((await record()).state).toBe('reserved');
    expect(await calls()).toEqual([]);
    await install('agy');
    expect((await run('start','antigravity','old-cli').done).value.code).toBe('antigravity-unsupported');
    expect((await record()).state).toBe('reserved');
    expect((await run('start','antigravity','prefix-flags').done).value.code).toBe('antigravity-unsupported');
    expect((await calls()).some(call=>call.op==='run')).toBe(false);
    expect((await run('start','antigravity').done).value.status).toBe('ready');
    expect(await readFile(sessionPath(home,'project'),'utf8')).toBe(pm);
  }, 15_000);

  it('keeps HappyHerd queued separate from its published result and explicit acceptance', async () => {
    const first = await run('start','happyherd').done;
    expect(first.value).toMatchObject({status:'queued',sessionId:WORKER});
    expect((await run('status','happyherd').done).value).toMatchObject({status:'queued',resultAvailable:false});
    expect((await run('result','happyherd').done).value.code).toBe('result-not-ready');
    expect((await run('accept','happyherd').done).value.code).toBe('accept-not-ready');
    expect((await run('start','happyherd').done).value).toMatchObject({status:'queued',reused:true});
    expect((await calls()).map(call=>call.op)).toEqual(['create','send']);
    expect((await calls())[1]).toMatchObject({fileMode:0o600});
    expect((await calls())[1].input).toContain(brief);
    expect((await calls())[0].argv).toEqual(['session','create','--local','--path',cwd,'--provider','codex','--json']);
    await writeFile(join(folder(),'result.txt'),'The selected worker completed its scoped handoff.',{mode:0o600});
    expect((await run('status','happyherd').done).value).toMatchObject({status:'queued',resultAvailable:true});
    expect((await run('result','happyherd').done).value.status).toBe('delivered');
    expect((await run('accept','happyherd').done).value.status).toBe('archived');
    expect((await run('accept','happyherd').done).value.status).toBe('archived');
    expect((await calls()).map(call=>call.op)).toEqual(['create','send','pm','archive']);
  }, 25_000);

  it('does not treat a success:false queued receipt as completed or resend to a different worker', async () => {
    expect((await run('start','happyherd','queued-failure').done).value.code).toBe('invalid-receipt');
    expect((await run('status','happyherd').done).value).toMatchObject({status:'created',resultAvailable:false,sessionId:WORKER});
    expect((await run('result','happyherd').done).value.code).toBe('result-not-ready');
    expect((await run('start','happyherd').done).value.status).toBe('queued');
    const sends = (await calls()).filter(call=>call.op==='send');
    expect(sends).toHaveLength(2);
    expect(sends[1].argv[2]).toBe(sends[0].argv[2]); expect(sends[1].argv[6]).toBe(sends[0].argv[6]);
    expect((await calls()).filter(call=>call.op==='create')).toHaveLength(1);
  }, 15_000);

  it('keeps missing HappyHerd retryable and standalone CLI available', async () => {
    await rm(join(bin,'happyherd'));
    await rm(join(bin,'agy'));
    const independent = await launch(['pm','send','--project','project','--json'], '', 'Analyze the provided facts.').done;
    expect(independent.code).toBe(0);
    expect((await calls()).map(call=>call.name)).toEqual(['codex']);
    expect((await run('start','happyherd').done).value.code).toBe('happyherd-unavailable');
    expect((await record()).state).toBe('reserved');
    await install('happyherd');
    expect((await run('start','happyherd').done).value.status).toBe('queued');
    expect((await calls()).map(call=>call.op)).toEqual(['pm','create','send']);
  }, 10_000);

  it.each(['antigravity','happyherd'])('stops its CLI on SIGTERM, retains uncertainty and never creates another %s worker', async via => {
    const running = run('start',via,'hang');
    let ended = false;
    void running.done.then(() => { ended = true; }, () => { ended = true; });
    for (let attempt=0;attempt<200;attempt++) {
      if (ended || (await calls()).some(call=>call.op===(via==='happyherd'?'create':'run'))) break;
      await new Promise(resolve=>setTimeout(resolve,25));
    }
    expect((await calls()).some(call=>call.op===(via==='happyherd'?'create':'run'))).toBe(true);
    running.child.kill('SIGTERM');
    expect((await running.done).code).toBe(1);
    expect((await record()).state).toBe('creating');
    const count = (await calls()).length;
    expect((await run('start',via).done).value.code).toBe('create-uncertain');
    expect((await calls()).length).toBe(count);
  }, 15_000);

  it('refuses a different route, changed owner, revision or write request before optional dispatch', async () => {
    expect((await run('start','antigravity','',['--write-file','file.txt']).done).code).toBe(2);
    expect((await run('revise','antigravity','',['--revision','r1']).done).code).toBe(2);
    expect(await calls()).toEqual([]);
    await run('start','antigravity').done;
    expect((await run('start','happyherd').done).value.code).toBe('route-mismatch');
    const saved = JSON.parse(await readFile(sessionPath(home,'project'),'utf8'));
    await writeFile(sessionPath(home,'project'),JSON.stringify({...saved,threadId:'different-pm'}));
    expect((await run('status','antigravity').done).value.code).toBe('owner-mismatch');
    expect((await run('result','antigravity').done).value.code).toBe('owner-mismatch');
    expect((await calls()).map(call=>call.name)).toEqual(['agy','agy']);
  }, 15_000);
});
