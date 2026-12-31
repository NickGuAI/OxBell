import { parseArgs } from 'node:util';
import { resolve } from 'node:path';
import { oxbellHome } from '../artifacts/record.js';
import { readHub } from '../google/hub.js';
import { createGwscli, type Gwscli } from '../google/gwscli.js';
import { createWorkspace } from '../google/workspace.js';
import { commonRules, commonRuleSchema, HubRulesError, RULE_TEMPLATES, ruleTemplateKey, updateHubRules } from '../google/hubRules.js';
import { readNativeFile } from '../native/nativeMemoryFiles.js';

export const HUB_RULES_HELP = `oxbell hub rules - editable Hub guidance and reusable procedures

  oxbell hub rules ensure [--json]
  oxbell hub rules show [--json]
  oxbell hub rules generate TEMPLATE
  oxbell hub rules propose --file FILE [--json]
  oxbell hub rules approve ID [--json]
  oxbell hub rules reject ID [--json]
  oxbell hub rules retire ID [--json]

ensure adds only missing Global, OldBlue, PM and Common Rules sections. Existing
text and entries are kept. Setup and upgrades never overwrite your edited Hub.
generate prints generic JSON locally; review it before propose writes to the Hub.
Templates: ${Object.keys(RULE_TEMPLATES).join(', ')}.
show lists Common Rules; edit role/global rules directly in the Projects tab.
Only Approved entries apply, within their scope and When condition. Proposals,
examples, rejected and retired rules never become worker instructions. Approve
and retire are explicit operator actions; retiring keeps the record for dedupe.
To revise, edit approved text in the Hub, or propose a new ID and retire the old
rule after approval. Only the Hub owner should adopt rules; use document sharing
to control who may edit. These rules never grant access or widen task authority.
PMs flag a known procedure on two distinct owner requests. OldBlue receives one
reminder on its next normal turn and may propose its generic template. No private
project text is extracted. See docs/COMMON-RULES.md for precedence and examples.`;

export async function handleHubRules(args: readonly string[], input: {
  home?: string; google?: (account: string) => Gwscli; print?: (text: string) => void;
} = {}): Promise<number> {
  const print = input.print ?? console.log;
  try {
    const { values, positionals, tokens } = parseArgs({ args: [...args], allowPositionals: true, tokens: true,
      options: { file: { type: 'string' }, json: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } } });
    if (values.help || !positionals.length || positionals[0] === 'help') { print(HUB_RULES_HELP); return 0; }
    const [action, id] = positionals;
    const options = tokens.filter(token => token.kind === 'option').map(token => token.name);
    if (new Set(options).size !== options.length || positionals.length > 2
      || !['ensure', 'show', 'generate', 'propose', 'approve', 'reject', 'retire'].includes(action!)
      || (['generate', 'approve', 'reject', 'retire'].includes(action!) ? !id : !!id)
      || (action === 'propose' ? !values.file : !!values.file)) throw new HubRulesError('usage', 'Run oxbell hub rules --help for supported arguments.');
    if (action === 'generate') {
      const key = ruleTemplateKey.safeParse(id);
      if (!key.success) throw new HubRulesError('usage', 'Choose a template listed by oxbell hub rules --help.');
      print(JSON.stringify(RULE_TEMPLATES[key.data], null, 2)); return 0;
    }
    let rule;
    if (action === 'propose') {
      const bytes = await readNativeFile(resolve(values.file!), 16000);
      const parsed = commonRuleSchema.safeParse(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)));
      if (!parsed.success) throw new HubRulesError('usage', 'The file must contain generic rule JSON with id, scope, when and instruction; no private identifiers, credentials, links or host paths.');
      rule = parsed.data;
    }
    const hub = await readHub(input.home ?? oxbellHome());
    if (!hub?.filled) throw new HubRulesError('setup-required', 'Complete Hub setup first.');
    const google = (input.google ?? (account => createGwscli({ account })))(hub.account);
    const profile = await google.call('people', 'get_user_profile');
    const email = profile.ok ? (profile.value as { emailAddress?: unknown })?.emailAddress : undefined;
    if (typeof email !== 'string' || email.toLowerCase() !== hub.account.toLowerCase()
      || google.account?.toLowerCase() !== hub.account.toLowerCase()) throw new HubRulesError('wrong-account', 'The configured Hub reading and document editing account could not be verified. No account was substituted.');
    let entries;
    if (action === 'show') {
      const document = await createWorkspace(google).docs.read(hub.id);
      if (!document.ok) throw new HubRulesError('hub-read-failed', 'The current Hub could not be read.');
      entries = commonRules(document.value);
    } else entries = await updateHubRules(google, hub.id, action === 'ensure' ? { kind: 'ensure' }
      : action === 'propose' ? { kind: 'propose', rule: rule! }
        : { kind: 'status', id: id!, status: action === 'approve' ? 'Approved' : action === 'reject' ? 'Rejected' : 'Retired' });
    print(JSON.stringify({ rules: entries }, null, values.json ? undefined : 2));
    return 0;
  } catch (error) {
    const code = error instanceof HubRulesError ? error.code : 'hub-rules-failed';
    const message = error instanceof HubRulesError ? error.message : 'The rules operation failed. Existing rules were kept; inspect the Hub before retrying an uncertain write.';
    print(args.includes('--json') ? JSON.stringify({ code, error: message }) : message);
    return code === 'usage' ? 2 : 1;
  }
}
