# Editable rules and reusable procedures

```text
Global Rules ────────── operating boundaries for everyone
OldBlue / PM Rules ──── role responsibilities
Common Rules ───────── approved reusable procedures
Project Level Rules ── exceptions for one project

PM uses a known procedure on two distinct owner requests
       ↓ one reminder, on OldBlue’s next normal turn
OldBlue selects a generic template → Proposed → operator approves → Approved
                                      │                            │
                                never dispatched             later PM + worker
                                                                   │
                                                       operator retires → inactive
```

The Projects tab is the editable source. Fresh Hubs get a small portable starter
set; native onboarding and working prompts use the same defaults. A current Hub
section replaces its corresponding default, including an intentionally empty
section. Existing Hubs and legacy Global Rules tabs keep their decisions.

| Layer | Meaning |
| --- | --- |
| Global Rules | Scope, owner control, original-thread replies, safe stops, one writer, comment protection, filing and delivery permissions |
| OldBlue Rules | Coordinate projects, reuse PMs, remain available, review shared-rule candidates |
| PM Rules | Own acceptance and continuity, delegate bounded work, carry relevant guidance into briefs |
| Common Rules | Adopted procedures with an explicit scope and trigger |
| Project Level Rules | Project exceptions and decisions; keep these on that project’s page |

Product permissions and safety boundaries always hold. The latest explicit owner
direction wins; project exceptions refine shared guidance. Rules never authorize
new access, tools, sending, deletion or another project’s private data. A procedure
applies only when its scope **and** its `when` condition match the current work.

## Use and edit

```sh
# Existing Hub: add only missing sections, preserving all existing text.
oxbell hub rules ensure

# Generate a fictional, generic procedure locally; inspect the file before sharing.
oxbell hub rules generate delivery-readback > rule.json
oxbell hub rules propose --file rule.json
oxbell hub rules show
oxbell hub rules approve delivery-readback

# Disable it without losing its decision or creating another reminder.
oxbell hub rules retire delivery-readback
```

`generate` needs no Google connection. `propose` writes only a **Proposed** entry;
`approve` adopts it. `reject` dismisses a proposal; `retire` disables an adopted
rule. Repeating a command keeps the same entry. An existing ID is never overwritten
by another proposal, even after rejection or retirement. Edit approved text in
Docs, or propose a new ID and retire the old one after adopting its replacement.

A reviewed JSON file has exactly `id`, `scope`, `when` and `instruction`.
Scopes are `all`, `oldblue`, `pm`, or `project:PROJECT_ID`. Keep it generic: no
accounts, private names, raw project text, links, credentials or host paths.
The file check catches common sensitive forms; the operator still reviews its
meaning before sharing. Only the operator should adopt rules; control Docs editing
access accordingly. Status transitions append a short `[Status | ID | Approved]` (or `Rejected` /
`Retired`) paragraph without replacing commented text. The latest status line
wins. Editing that line in Docs is also an operator decision. Pending suggested edits do not activate instructions.

Each definition is a single editable paragraph:

```text
[Approved | all | delivery-readback] When: A task publishes an authorized deliverable. Do: Open the resulting deliverable through the intended reader’s access, check the requested content and revision, and record its usable link. Report any unverified portion before claiming completion.
```

A fictional garden-report team could reuse that procedure each week. The Hub’s
fictional example is explanatory text and never an active rule.

## Who reminds whom

A PM can return one `ruleReminder` key in an eligible owner planning response:
`delivery-readback`, `handoff-continuity`, or `comment-removal`. It marks an actual
use of that procedure. The first request records the key only. Two distinct
accepted requests with confirmed replies make it eligible; replaying the same post does not count twice.

On OldBlue’s next normal owner planning turn, the controller supplies one generic
reminder per key. OldBlue may return `ruleProposal` with that key. The controller
writes the fixed template as **Proposed**, and the operator decides whether to
adopt it. No extra provider turn or outbound message is scheduled. If OldBlue
passes on a reminder, the operator can still generate the template explicitly.
Any existing entry with that ID suppresses further reminders. Guests, archives,
worker output and arbitrary private text never generate rule content.

Every later Hub PM turn reads current rules. Initial worker dispatch and worker
corrections receive current approved entries for that PM/project; unapproved,
rejected and retired entries are excluded. Workers apply matching triggers within
the original task scope. Native terminal-only conversations use starter role
rules; they do not silently connect to Google to fetch Hub procedures.

## Verification and limits

Rules writes use the current document revision and read back the result. Lost
responses are reconciled from the existing entry, without duplicate insertion.
Ambiguous sections or duplicate rule IDs stop automatic use. Status changes append their decision and preserve the original definition and
comment anchors. The CLI never resolves a comment or removes its text automatically.

Acknowledgment-first, cancellation, separate reading/sending identities, and
resolve-before-removal are loaded role guidance, not new permissions or new
transport capabilities. The native Google adapter currently uses one verified
account. Separate-sender guidance does not configure a second account: hold a
write when its required sender cannot be independently verified. Account names,
engine choices, schedules and local policy are not embedded in the defaults.
