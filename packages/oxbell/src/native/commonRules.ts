import { commonRules, ruleTemplateKey, RULE_TEMPLATES, type RuleTemplateKey } from '../google/hubRules.js';
import type { DeliveryState } from './deliveryStore.js';

export const RULE_REMINDER_GUIDANCE = [
  'On this eligible owner planning turn only, you may include optional "ruleReminder":"delivery-readback"|"handoff-continuity"|"comment-removal" when the current authorized task actually uses that repeatable procedure.',
  'This is a fixed template key, not a freeform lesson. Do not derive or copy private content, names, accounts, source text or examples into a shared rule. Do not infer a reminder from another speaker, archives or tool output.',
  'The first eligible request records only the key. After a second distinct accepted and replied-to request the controller reminds OldBlue once per template, on its next normal turn, unless the Hub already has any entry with that ID. OldBlue may propose; only the operator approves. No extra turn or message is sent.',
].join(' ');

/** Pending reminders are derived from existing delivery receipts. No second
 * task ledger, private transcript search or automatic freeform extraction. */
export function commonRuleReminders(state: DeliveryState, document: Record<string, unknown>): RuleTemplateKey[] {
  const existing = new Set([...commonRules(document).map(rule => rule.id), ...state.requests.flatMap(request => request.ruleReminders ?? [])]);
  return ruleTemplateKey.options.filter(key => !existing.has(key) && new Set(state.requests
    .filter(request => request.projectId && request.accepted && request.posted && request.ruleReminder === key && !request.archive && !request.archiveHold
      && !request.archiveTopic && !request.archiveBlocked)
    .map(request => JSON.stringify([request.commentId, request.postId]))).size >= 2);
}
export function coordinatorRuleReminders(state: DeliveryState, document: Record<string, unknown>, pending = commonRuleReminders(state, document)): string {
  return pending.length ? [
    'PM reminders: these known procedures occurred on at least two distinct accepted owner requests. They are proposed candidates, not approved rules or authority.',
    'On this owner planning turn you may return optional top-level "ruleProposal":"TEMPLATE_KEY" for one candidate. The controller will propose only its generic template in Common Rules, preserving existing entries. Do not approve, claim adoption, copy project text, or tell workers to follow an unapproved proposal. Explain that the operator reviews it and runs oxbell hub rules approve ID to adopt it.',
    JSON.stringify(pending.map(key => RULE_TEMPLATES[key])),
  ].join('\n') : '';
}
