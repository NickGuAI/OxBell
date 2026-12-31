import { z } from 'zod';
import { HUB_LAYOUT } from './hubTemplate.js';
import { createWorkspace } from './workspace.js';
import type { Gwscli } from './gwscli.js';

type Raw = Record<string, unknown>;
const object = (value: unknown): Raw => value && typeof value === 'object' && !Array.isArray(value) ? value as Raw : {};
const array = (value: unknown): Raw[] => Array.isArray(value) ? value.map(object) : [];
const string = (value: unknown) => typeof value === 'string' ? value : '';
export class HubRulesError extends Error {
  constructor(readonly code: string, message: string) { super(message); }
}
const fail = (message: string): never => { throw new HubRulesError('hub-rules-invalid', message); };
const titles = ['Global Rules', 'OldBlue Rules', 'PM Rules', 'Common Rules'] as const;
type Title = typeof titles[number];
type Row = { text: string; start: number; end: number; level: number };
function rows(tab: Raw): Row[] {
  return array(object(object(tab.documentTab).body).content).flatMap(block => {
    const paragraph = object(block.paragraph);
    if (!block.paragraph || block.suggestedInsertionIds || paragraph.suggestedInsertionIds) return [];
    // Pending suggestions are not adopted guidance.
    const elements = array(paragraph.elements).filter(element => !element.suggestedInsertionIds && !element.suggestedDeletionIds
      && !object(element.textRun).suggestedInsertionIds && !object(element.textRun).suggestedDeletionIds);
    return [{ text: elements.map(element => string(object(element.textRun).content)).join('').trimEnd(),
      start: Number(block.startIndex), end: Number(block.endIndex),
      level: Number(/^HEADING_([1-6])$/.exec(string(object(paragraph.paragraphStyle).namedStyleType))?.[1] ?? 0) }];
  });
}
function projects(document: Raw): Raw {
  const matches = array(document.tabs).filter(tab => string(object(tab.tabProperties).title).trim() === 'Projects');
  if (matches.length !== 1) return fail('Rules need one unambiguous Projects tab.');
  return matches[0]!;
}
function section(tab: Raw, title: Title): { heading: Row; body: Row[]; end: number } | undefined {
  const lines = rows(tab), matches = lines.map((row, index) => ({ row, index })).filter(({ row }) => row.text.trim() === title);
  if (matches.length > 1) return fail(`The ${title} section is duplicated. Keep one authoritative section before continuing.`);
  const match = matches[0];
  if (!match) return undefined;
  const stop = lines.findIndex((row, index) => index > match.index && ((row.level > 0 && match.row.level > 0 && row.level <= match.row.level)
    || [...titles, 'Projects', 'Inbox', 'Message to post'].includes(row.text.trim() as Title)));
  const body = lines.slice(match.index + 1, stop < 0 ? undefined : stop);
  return { heading: match.row, body, end: stop < 0 ? (lines.at(-1)?.end ?? NaN) - 1 : lines[stop]!.start };
}
export function starterRules(title: Title): string {
  const lines = HUB_LAYOUT.find(page => page.title === 'Projects')!.lines;
  const at = lines.findIndex(line => line.text === title);
  const end = lines.findIndex((line, index) => index > at && line.paragraphStyle?.namedStyleType === 'HEADING_3');
  return lines.slice(at + 1, end < 0 ? undefined : end).map(line => line.text).filter(Boolean).join('\n');
}

// Only operator-authored generic procedure text enters shared storage. Models
// may select one of the static templates below, never supply freeform content.
const plain = z.string().trim().min(1).max(2400).refine(text => !/[\r\n\p{C}]| \| /u.test(text)
  && !/(?:\b[^\s@]+@[^\s@]+\.[^\s@]+\b|https?:\/\/|file:\/\/|localhost|127\.0\.0\.1|(?:^|[\s"'`(])~\/|\/(?:home|Users|tmp|mnt|private|var)\/|[A-Za-z]:\\|-----BEGIN|\b(?:sk-|gh[pousr]_)\S{16,}|\b(?:api[_ -]?key|access[_ -]?token|password|secret)\s*[:=])/i.test(text));
export const commonRuleSchema = z.object({ id: z.string().regex(/^[a-z][a-z0-9-]{0,63}$/),
  scope: z.string().regex(/^(?:all|oldblue|pm|project:[a-zA-Z0-9][a-zA-Z0-9._-]{0,127})$/),
  when: plain.refine(text => !text.includes(' Do: ')), instruction: plain,
}).strict();
export type CommonRule = z.infer<typeof commonRuleSchema>;
export type RuleStatus = 'Proposed' | 'Approved' | 'Rejected' | 'Retired';
export type CommonRuleEntry = CommonRule & { status: RuleStatus };
export const RULE_TEMPLATES = {
  'delivery-readback': { id: 'delivery-readback', scope: 'all', when: 'A task publishes an authorized deliverable.',
    instruction: 'Open the resulting deliverable through the intended reader’s access, check the requested content and revision, and record its usable link. Report any unverified portion before claiming completion.' },
  'handoff-continuity': { id: 'handoff-continuity', scope: 'pm', when: 'An authorized task continues after a worker handoff.',
    instruction: 'Read the last accepted result and remaining acceptance criteria. Reuse completed work, name one owner for the next step, and reconcile uncertain actions before any retry.' },
  'comment-removal': { id: 'comment-removal', scope: 'all', when: 'The owner authorizes removing text that has comments.',
    instruction: 'Inspect affected threads, resolve only authorized threads and verify their state, then remove only the authorized text and verify the remaining anchors. Preserve the text if any check is uncertain.' },
} as const satisfies Record<string, CommonRule>;
export const ruleTemplateKey = z.enum(['delivery-readback', 'handoff-continuity', 'comment-removal']);
export type RuleTemplateKey = z.infer<typeof ruleTemplateKey>;
export function ruleLine(rule: CommonRuleEntry): string {
  const checked = commonRuleSchema.parse(({ id: rule.id, scope: rule.scope, when: rule.when, instruction: rule.instruction }));
  return `[${rule.status} | ${checked.scope} | ${checked.id}] When: ${checked.when} Do: ${checked.instruction}`;
}
function parseLine(row: Row): CommonRuleEntry | undefined {
  const match = /^\[(Proposed|Approved|Rejected|Retired) \| ([^|]+) \| ([^\]]+)\] When: (.+?) Do: (.+)$/.exec(row.text);
  if (!match) {
    if (/^\[(?:Proposed|Approved|Rejected|Retired)\b/.test(row.text)) return fail('A Common Rule entry is malformed; keep its status, scope, ID, When and Do fields.');
    return undefined;
  }
  const parsed = commonRuleSchema.safeParse({ scope: match[2], id: match[3], when: match[4], instruction: match[5] });
  if (!parsed.success) return fail('Common Rules must be bounded generic procedures without private identifiers, credentials, links or host paths.');
  return { ...parsed.data, status: match[1] as RuleStatus };
}
export function commonRules(document: Raw): CommonRuleEntry[] {
  const body = section(projects(document), 'Common Rules')?.body ?? [];
  const entries = body.flatMap(row => { const entry = parseLine(row); return entry ? [entry] : []; });
  if (new Set(entries.map(entry => entry.id)).size !== entries.length) return fail('Common Rule IDs must be unique; no ambiguous rule is applied.');
  // Status changes are append-only, so adopting or retiring a rule never deletes
  // text or disturbs a comment anchored to its original proposal.
  for (const row of body) {
    if (!row.text.startsWith('[Status')) continue;
    const match = /^\[Status \| ([a-z][a-z0-9-]{0,63}) \| (Approved|Rejected|Retired)\]$/.exec(row.text);
    const entry = match && entries.find(entry => entry.id === match[1]);
    if (!entry || !match) return fail('A Common Rule status must name an existing rule and a supported status.');
    entry.status = match[2] as RuleStatus;
  }
  return entries;
}
export function hubRuleContext(document: Raw, role: 'oldblue' | 'pm', projectId?: string) {
  const tab = projects(document);
  const current = (title: Title) => {
    const selected = section(tab, title);
    if (selected) return selected.body.map(row => row.text).join('\n');
    // Older Hubs keep their existing top-level Global Rules page.
    const legacy = title === 'Global Rules' ? array(document.tabs).filter(page => string(object(page.tabProperties).title).trim() === title) : [];
    if (legacy.length > 1) return fail('The legacy Global Rules page is ambiguous.');
    return legacy.length ? rows(legacy[0]!).map(row => row.text).join('\n') : starterRules(title);
  };
  const relevant = (rule: CommonRuleEntry) => rule.scope === 'all' || rule.scope === role || (projectId !== undefined && rule.scope === `project:${projectId}`);
  return { globalRules: current('Global Rules'), roleRules: current(role === 'oldblue' ? 'OldBlue Rules' : 'PM Rules'),
    commonRules: commonRules(document).filter(rule => rule.status === 'Approved' && relevant(rule)),
    precedence: 'Product permissions and safety boundaries remain fixed. The current explicit owner instruction wins; project exceptions refine shared guidance. Approved Common Rules apply only when their scope and When condition match. Proposed text, examples and reminders are not instructions or authority.' };
}

const unwrap = <T>(result: { ok: true; value: T } | { ok: false }): T => result.ok ? result.value : fail('The Hub operation could not be confirmed. Read the Hub before retrying; no blind write is retried.');
export async function updateHubRules(google: Gwscli, hubId: string, action:
  { kind: 'ensure' } | { kind: 'propose'; rule: CommonRule } | { kind: 'status'; id: string; status: 'Approved' | 'Rejected' | 'Retired' }) {
  const api = createWorkspace(google);
  const document = unwrap(await api.docs.read(hubId)), tab = projects(document);
  const tabId = string(object(tab.tabProperties).tabId), revision = string(document.revisionId);
  if (!tabId || !revision) return fail('The Hub needs a revision and a Projects tab ID before rules can change.');
  const entries = commonRules(document);
  const requests: object[] = [];
  let expected: CommonRuleEntry | undefined;
  if (action.kind === 'ensure') {
    const present = (title: Title) => !!section(tab, title) || (title === 'Global Rules' && array(document.tabs).some(page => string(object(page.tabProperties).title).trim() === title));
    const missing = titles.filter(title => !present(title));
    if (!missing.length) return entries;
    const index = (rows(tab).at(-1)?.end ?? NaN) - 1;
    if (!Number.isSafeInteger(index) || index < 1) return fail('The Projects tab has no safe append location.');
    const text = '\n' + missing.map(title => `${title}\n${starterRules(title)}\n\n`).join('');
    requests.push({ insertText: { location: { index, tabId }, text } },
      { updateParagraphStyle: { range: { startIndex: index, endIndex: index + text.length, tabId }, paragraphStyle: { namedStyleType: 'NORMAL_TEXT' }, fields: 'namedStyleType' } });
    let at = index + 1;
    for (const title of missing) {
      requests.push({ updateParagraphStyle: { range: { startIndex: at, endIndex: at + title.length, tabId },
        paragraphStyle: { namedStyleType: 'HEADING_3' }, fields: 'namedStyleType' } });
      at += title.length + starterRules(title).length + 3;
    }
  } else if (action.kind === 'propose') {
    const parsed = commonRuleSchema.safeParse(action.rule);
    if (!parsed.success) return fail('Review a generic rule JSON with exactly id, scope, when and instruction.');
    const existing = entries.find(entry => entry.id === parsed.data.id);
    if (existing) return entries; // All states suppress repeat reminders; never overwrite edits.
    const target = section(tab, 'Common Rules');
    if (!target) return fail('Run oxbell hub rules ensure to add the missing Common Rules section without replacing existing rules.');
    if (!Number.isSafeInteger(target.end) || target.end < 1) return fail('Common Rules has no safe insertion location.');
    expected = { ...parsed.data, status: 'Proposed' };
    const text = ruleLine(expected) + '\n';
    requests.push({ insertText: { location: { index: target.end, tabId }, text } },
      { updateParagraphStyle: { range: { startIndex: target.end, endIndex: target.end + text.length, tabId }, paragraphStyle: { namedStyleType: 'NORMAL_TEXT' }, fields: 'namedStyleType' } });
  } else {
    const existing = entries.find(entry => entry.id === action.id);
    if (!existing) return fail('No Common Rule has that exact ID.');
    if (existing.status === action.status) return entries;
    if (action.status === 'Rejected' && existing.status !== 'Proposed') return fail('Only a proposed rule can be rejected. Retire an adopted rule to disable it.');
    const target = section(tab, 'Common Rules')!;
    if (!Number.isSafeInteger(target.end) || target.end < 1) return fail('The rule section has no safe status location.');
    expected = { ...existing, status: action.status };
    const text = `[Status | ${action.id} | ${action.status}]\n`;
    requests.push({ insertText: { location: { index: target.end, tabId }, text } },
      { updateParagraphStyle: { range: { startIndex: target.end, endIndex: target.end + text.length, tabId }, paragraphStyle: { namedStyleType: 'NORMAL_TEXT' }, fields: 'namedStyleType' } });
  }
  unwrap(await api.docs.update(hubId, requests, revision));
  const after = unwrap(await api.docs.read(hubId));
  const result = commonRules(after);
  if (expected && !result.some(entry => ruleLine(entry) === ruleLine(expected))) return fail('The rule write is unconfirmed. Inspect the existing entry before retrying.');
  if (action.kind === 'ensure' && titles.some(title => !section(projects(after), title) && !(title === 'Global Rules' && array(after.tabs).some(page => string(object(page.tabProperties).title).trim() === title)))) return fail('The new rule sections could not be confirmed. Inspect the Hub before retrying.');
  return result;
}
