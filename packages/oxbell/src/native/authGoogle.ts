import { spawn } from 'node:child_process';
import { stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { OXBELL_COMMANDS, fail, findGwscli, gwscliCommand, signedInProfile, type GoogleResult, type Profile } from '../google/gwscli.js';
import { googleSetupGuide } from '../google/setupGuide.js';

export interface GoogleAuthorizationInput {
  account?: string;
  credentials?: string;
  /** Renew missing command grants, without logging out or changing accounts. */
  force?: boolean;
}

export interface GoogleAuthorizationDependencies {
  profile?: typeof signedInProfile;
  locate?: typeof findGwscli;
  run?: (command: string, args: string[]) => Promise<boolean>;
  notice?: (text: string) => void;
  nodeMajor?: number;
}

/** The supported tool owns browser consent and credentials; OxBell never reads them. */
function terminal(command: string, args: string[]): Promise<boolean> {
  return new Promise(resolve => {
    // Keep stdout free for --json. The browser/terminal flow remains interactive.
    const child = spawn(command, args, { stdio: ['inherit', 2, 2], shell: false });
    const timer = setTimeout(() => child.kill(), 10 * 60_000);
    const done = (ok: boolean) => { clearTimeout(timer); resolve(ok); };
    child.once('error', () => done(false));
    child.once('close', code => done(code === 0));
  });
}

/** Install only if missing, reuse existing sign-in, otherwise complete Google's flow here. */
export async function authorizeGoogle(input: GoogleAuthorizationInput = {}, dependencies: GoogleAuthorizationDependencies = {}): Promise<GoogleResult<Profile>> {
  const profile = dependencies.profile ?? signedInProfile;
  const locate = dependencies.locate ?? findGwscli;
  const run = dependencies.run ?? terminal;
  const notice = dependencies.notice ?? console.error;
  let current = await profile();
  // Renewal must retain the observed account even if the caller omitted it.
  const selectedAccount = input.account ?? (current.ok ? current.value.emailAddress : undefined);
  const matches = (value: Profile) => !selectedAccount || value.emailAddress.toLowerCase() === selectedAccount.toLowerCase();
  if (current.ok && !matches(current.value)) return fail('wrong-account', 'The signed-in Google account differs from the saved or requested account. No account was changed.');
  if (current.ok && !input.force) return current;
  if (!current.ok && !['not-installed', 'not-signed-in', 'not-configured', 'missing-scopes'].includes(current.error.kind)) return current;
  if (!current.ok && current.error.kind === 'not-installed') {
    if ((dependencies.nodeMajor ?? Number(process.versions.node.split('.')[0])) < 22) {
      notice(googleSetupGuide());
      return fail('not-installed', 'The official npm launcher needs Node.js 22+. Upgrade Node.js or install the official binary, then rerun oxbell setup.');
    }
    notice('Installing Google Workspace CLI for OxBell setup.');
    if (!await run('npm', ['install', '--global', '@googleworkspace/gwscli'])) {
      return fail('not-installed', 'Google Workspace CLI installation did not finish.');
    }
    current = await profile();
    if (current.ok) {
      if (!matches(current.value)) return fail('wrong-account', 'The installed CLI is signed in as a different account. No account was changed.');
      if (!input.force) return current;
    } else if (!['not-signed-in', 'not-configured', 'missing-scopes'].includes(current.error.kind)) return current;
  }
  const executable = locate();
  if (!executable) return fail('not-installed', 'Google Workspace CLI is not available on PATH after installation.');
  if (!current.ok) notice(googleSetupGuide());
  // A grant renewal never replaces the configured client or removes its tokens.
  if (input.credentials && !input.force) {
    const path = resolve(input.credentials);
    if (!await stat(path).then(file => file.isFile(), () => false)) return fail('failed', 'The OAuth client file must be an existing file.');
    if (!await run(...gwscliCommand(executable, ['auth', 'setup', `--oauth_client_file=${path}`]))) {
      return fail('not-signed-in', 'Google Workspace could not configure the supplied OAuth client.');
    }
  } else if (!current.ok && current.error.kind === 'not-configured') {
    notice('Create and download your OAuth client first. Google will ask for its file path and your confirmation in this terminal.');
    if (!await run(...gwscliCommand(executable, ['auth', 'setup']))) return fail('not-configured', 'Google OAuth client setup was cancelled or did not finish.');
  }
  notice('Complete the Google Workspace sign-in and consent in your browser. Setup will continue here.');
  if (!await run(...gwscliCommand(executable, ['auth', 'login', ...OXBELL_COMMANDS]))) {
    return fail('not-signed-in', 'Google authorization was cancelled or did not finish. Rerun oxbell setup to continue.');
  }
  current = await profile({ executable });
  if (current.ok && !matches(current.value)) return fail('wrong-account', 'Google signed in as a different account. Saved OxBell resources were not changed.');
  return current;
}
