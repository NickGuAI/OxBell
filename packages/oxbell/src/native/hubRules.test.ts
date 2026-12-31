import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { hubStore } from '../google/hub.js';
import { handleHubRules } from '../commands/hubRules.js';
import { describe, it, expect, vi } from 'vitest';
import { commonRules, hubRuleContext, ruleLine, RULE_TEMPLATES, starterRules, updateHubRules } from '../google/hubRules.js';
import type { Gwscli } from '../google/gwscli.js';
import { HUB_LAYOUT } from '../google/hubTemplate.js';
import { hubPageRequests } from '../google/hubRender.js';
import { applyPresentationRequest, textTab } from './deliveryPage.testSupport.js';
import { commonRuleReminders, coordinatorRuleReminders } from './commonRules.js';
import type { DeliveryState } from './deliveryStore.js';
import { nativeOnboardingInstructions, nativeWorkInstructions } from './onboarding.js';

// Synthetic Docs transport, preserving exact UTF-16 edit positions and revisions.
function fixture(text = 'Projects\nExisting project decisions.\n') {
  const tab = textTab('projects', 'Projects', text);
  const document = { revisionId: 'rev-1', tabs: [tab] };
  let failAfterWrite = false;
  const google: Gwscli = { account: 'operator@example.test', call: vi.fn<Gwscli['call']>(async (_service, operation, args = {}) => {
    if (operation === 'get_user_profile') return { ok: true, value: { emailAddress: 'operator@example.test' } };
    if (operation === 'read_doc') return { ok: true, value: { content: structuredClone(document) } };
    if (operation !== 'update_doc') throw new Error('Unexpected synthetic operation');
    expect(JSON.parse(String(args.writeControl)).requiredRevisionId).toBe(document.revisionId);
    for (const raw of args.requests as string[]) applyPresentationRequest(tab, JSON.parse(raw));
    document.revisionId += '-next';
    if (failAfterWrite) { failAfterWrite = false; throw new Error('Lost response'); }
    return { ok: true, value: {} };
  }) };
  return { tab, document, google, loseResponse: () => { failAfterWrite = true; } };
}
const plainText = (tab: ReturnType<typeof textTab>) => tab.documentTab.body.content.map((block: { paragraph: { elements: { textRun: { content: string } }[] } }) => block.paragraph.elements.map(element => element.textRun.content).join('')).join('');

describe('editable Hub rules and Common Rule lifecycle', () => {
  it('ships portable role defaults in fresh Hub content and actual native prompts', () => {
    const f = fixture('\n');
    const page = HUB_LAYOUT.find(page => page.title === 'Projects')!;
    for (const request of hubPageRequests(page.lines, 'projects')) applyPresentationRequest(f.tab, request);
    const context = hubRuleContext(f.document, 'pm', 'garden');
    expect(context.globalRules).toContain('Acknowledge each new owner post');
    expect(context.roleRules).toContain('Delegate independent substantive work');
    expect(commonRules(f.document)).toEqual([]);
    expect(plainText(f.tab)).toContain('Fictional example (inactive)');
    for (const role of ['pm', 'oldblue'] as const) {
      expect(nativeWorkInstructions(role)).toContain(starterRules('Global Rules'));
      expect(nativeOnboardingInstructions(role)).toContain(starterRules(role === 'pm' ? 'PM Rules' : 'OldBlue Rules'));
    }
    expect(nativeWorkInstructions('pm')).toContain('hold that write');
    expect(nativeWorkInstructions('pm')).toContain('read back their resolved state');
  });

  it('upgrades missing sections once, preserving existing global decisions and role edits', async () => {
    const f = fixture('Global Rules\nUse the operator’s existing policy.\nProjects\nExisting project decisions.\n');
    await updateHubRules(f.google, 'hub-fiction', { kind: 'ensure' });
    const before = plainText(f.tab);
    expect(before).toContain('Use the operator’s existing policy.');
    expect(before.match(/^Common Rules$/gm)).toHaveLength(1);
    expect(hubRuleContext(f.document, 'oldblue').globalRules).toContain('existing policy');
    const writes = vi.mocked(f.google.call).mock.calls.filter(call => call[1] === 'update_doc').length;
    await updateHubRules(f.google, 'hub-fiction', { kind: 'ensure' });
    expect(plainText(f.tab)).toBe(before);
    expect(vi.mocked(f.google.call).mock.calls.filter(call => call[1] === 'update_doc')).toHaveLength(writes);
  });

  it('keeps a legacy Global Rules page authoritative and honors an intentionally empty role section', async () => {
    const f = fixture('PM Rules\n\nProjects\n');
    f.document.tabs.push(textTab('legacy', 'Global Rules', 'Existing legacy policy.\n'));
    await updateHubRules(f.google, 'hub-fiction', { kind: 'ensure' });
    expect(hubRuleContext(f.document, 'pm').globalRules).toContain('Existing legacy policy');
    expect(hubRuleContext(f.document, 'pm').roleRules.trim()).toBe('');
    expect(plainText(f.tab)).not.toMatch(/^Global Rules$/m);
  });

  it('deduplicates recurring PM reminders, proposes, approves, scopes, edits and retires without extracting project content', async () => {
    const f = fixture();
    await updateHubRules(f.google, 'hub-fiction', { kind: 'ensure' });
    const state = { version: 1, hubId: 'hub-fiction', account: 'operator@example.test', routes: [], requests: [] } as DeliveryState;
    const request = (id: string) => ({ id, commentId: id, postId: id, tabId: 'garden-tab', content: 'PRIVATE_PROJECT_CANARY', threadId: 'pm-thread', projectId: 'garden', accepted: true, posted: `reply-${id}`, ruleReminder: 'delivery-readback' as const });
    state.requests.push(request('one'));
    expect(commonRuleReminders(state, f.document)).toEqual([]);
    state.requests.push(request('one')); // same source, not another occurrence
    expect(commonRuleReminders(state, f.document)).toEqual([]);
    state.requests.push(request('two'));
    expect(commonRuleReminders(state, f.document)).toEqual(['delivery-readback']);
    expect(coordinatorRuleReminders(state, f.document)).not.toContain('PRIVATE_PROJECT_CANARY');
    const notified = { ...request('coordinator-notice'), projectId: undefined, ruleReminder: undefined, ruleReminders: ['delivery-readback' as const] };
    state.requests.push(notified);
    expect(commonRuleReminders(state, f.document)).toEqual([]);
    state.requests.pop();
    await updateHubRules(f.google, 'hub-fiction', { kind: 'propose', rule: RULE_TEMPLATES['delivery-readback'] });
    expect(commonRuleReminders(state, f.document)).toEqual([]);
    expect(hubRuleContext(f.document, 'pm', 'garden').commonRules).toEqual([]);
    f.loseResponse();
    await expect(updateHubRules(f.google, 'hub-fiction', { kind: 'status', id: 'delivery-readback', status: 'Approved' })).rejects.toThrow('Lost response');
    await updateHubRules(f.google, 'hub-fiction', { kind: 'status', id: 'delivery-readback', status: 'Approved' });
    expect(hubRuleContext(f.document, 'pm', 'garden').commonRules).toHaveLength(1);
    await updateHubRules(f.google, 'hub-fiction', { kind: 'propose', rule: RULE_TEMPLATES['delivery-readback'] });
    expect(commonRules(f.document)).toHaveLength(1);
    await updateHubRules(f.google, 'hub-fiction', { kind: 'propose', rule: { ...RULE_TEMPLATES['handoff-continuity'], scope: 'project:garden' } });
    await updateHubRules(f.google, 'hub-fiction', { kind: 'status', id: 'handoff-continuity', status: 'Approved' });
    expect(hubRuleContext(f.document, 'pm', 'other').commonRules).toHaveLength(1);
    expect(hubRuleContext(f.document, 'pm', 'garden').commonRules).toHaveLength(2);
    expect(hubRuleContext(f.document, 'oldblue').commonRules).toHaveLength(1);
    await updateHubRules(f.google, 'hub-fiction', { kind: 'status', id: 'delivery-readback', status: 'Retired' });
    expect(hubRuleContext(f.document, 'pm', 'other').commonRules).toEqual([]);
    expect(commonRuleReminders(state, f.document)).toEqual([]);
  });

  it('preserves an edited approved procedure and blocks ambiguous or private rule content', async () => {
    const rule = { ...RULE_TEMPLATES['delivery-readback'], instruction: 'Check only the selected public report and its source.', status: 'Approved' as const };
    const f = fixture(`Common Rules\n${ruleLine(rule)}\nProjects\n`);
    await updateHubRules(f.google, 'hub-fiction', { kind: 'ensure' });
    await updateHubRules(f.google, 'hub-fiction', { kind: 'propose', rule: RULE_TEMPLATES['delivery-readback'] });
    expect(hubRuleContext(f.document, 'pm').commonRules[0]?.instruction).toBe(rule.instruction);
    await expect(updateHubRules(f.google, 'hub-fiction', { kind: 'propose', rule: { ...RULE_TEMPLATES['handoff-continuity'], instruction: 'Contact private@example.test.' } })).rejects.toThrow('generic rule');
    await expect(updateHubRules(f.google, 'hub-fiction', { kind: 'propose', rule: { ...RULE_TEMPLATES['handoff-continuity'], when: 'A field includes Do: a delimiter.' } })).rejects.toThrow('generic rule');
    const duplicate = fixture(`Common Rules\n${ruleLine(rule)}\n${ruleLine(rule)}\n`);
    expect(() => commonRules(duplicate.document)).toThrow('unique');
    f.tab.documentTab.commentAnchors.protected = {};
    await updateHubRules(f.google, 'hub-fiction', { kind: 'status', id: rule.id, status: 'Retired' });
    expect(plainText(f.tab)).toContain(ruleLine(rule));
    expect(f.tab.documentTab.commentAnchors.protected).toEqual({});
    expect(commonRules(f.document)[0]?.status).toBe('Retired');
  });
});


it('runs generation, proposal and adoption through the command handler with an isolated synthetic Hub', async () => {
  const home = await mkdtemp(join(tmpdir(), 'oxbell-rules-cli-'));
  try {
    const f = fixture();
    const lines: string[] = [];
    const google = vi.fn(() => f.google);
    const io = { home, google, print: (line: string) => lines.push(line) };
    expect(await handleHubRules(['generate', 'delivery-readback'], io)).toBe(0);
    expect(google).not.toHaveBeenCalled();
    const candidate = join(home, 'generic-rule.json');
    await writeFile(candidate, lines.at(-1)!, { mode: 0o600 });
    await hubStore(home).write({ account: 'operator@example.test', id: 'hub-fiction', filled: true });
    expect(await handleHubRules(['ensure'], io)).toBe(0);
    expect(await handleHubRules(['propose', '--file', candidate], io)).toBe(0);
    expect(commonRules(f.document)[0]?.status).toBe('Proposed');
    expect(await handleHubRules(['approve', 'delivery-readback'], io)).toBe(0);
    expect(await handleHubRules(['show', '--json'], io)).toBe(0);
    expect(JSON.parse(lines.at(-1)!).rules[0].status).toBe('Approved');
    expect(await handleHubRules(['reject', 'delivery-readback'], io)).toBe(1);
    expect(await handleHubRules(['retire', 'delivery-readback'], io)).toBe(0);
    google.mockImplementation(() => ({ ...f.google, account: 'different@example.test' }));
    expect(await handleHubRules(['approve', 'delivery-readback'], io)).toBe(1);
    expect(commonRules(f.document)[0]?.status).toBe('Retired');
  } finally { await rm(home, { recursive: true, force: true }); }
});
