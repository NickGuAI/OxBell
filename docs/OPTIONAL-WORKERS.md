# Optional worker routes

```text
Existing OxBell PM ── explicit task + route ─┬─ Antigravity CLI → ready
                                           └─ HappyHerd → queued → result file
                                                                  │
                            status: local receipt + available result
                                                                  │
                            result → original PM → explicit accept
```

Both routes are optional. Setup, OldBlue, PMs and automatic Hub workers keep
their existing Codex/Claude choices. OxBell does not install, sign in to, or
substitute these tools. Use an existing independent PM and its saved workspace.

| Route | Command on PATH | Supported work | Limits |
| --- | --- | --- | --- |
| `antigravity` | `agy` | Analyze evidence supplied in the brief; save one fresh conversation's final answer | No tool approvals, including workspace reads. No writes, revisions, SSH use or PM sessions through this route |
| `happyherd` | `happyherd` | Start a local session in the PM's saved workspace, send its brief, deliver its published result, then archive on explicit acceptance | Existing HappyHerd installation, daemon and sign-in required. Its own provider permissions apply; OxBell does not widen them |

## Antigravity

```sh
oxbell worker start --via antigravity --project example --task analysis-1 --json < brief.txt
oxbell worker status --via antigravity --project example --task analysis-1 --json
oxbell worker result --via antigravity --project example --task analysis-1 --json
oxbell worker accept --via antigravity --project example --task analysis-1 --json
```

OxBell checks `agy --help` for the required flags before dispatch. It runs the
documented stdin `stream-json` protocol, with one prompt, in a new conversation.
Only a matching conversation and workspace, one `SUCCESS` result and a clean
process exit produce `ready`. Shell syntax in the brief stays text. The brief
is not a command-line argument. See the [public headless contract](https://antigravity.google/docs/cli/headless/).

Invocation settings use `--mode plan`, `toolPermission: strict` and
`allowNonWorkspaceAccess: false`; slash command expansion is disabled.
Strict mode requires approval for every tool, including file reads, and this
headless route grants none. Include the evidence in the brief and review any
missing evidence in the answer. The provider can still load its own trusted
configuration and save conversation history. `--sandbox` requests the provider's
platform-dependent terminal restrictions; it is not an OxBell containment
guarantee. See the [public CLI reference](https://antigravity.google/docs/cli/reference/).

The stream header must name `strict` or `request-review`; permissive and unknown
values are rejected. The documented strict setting is the approval control;
the header is not independent proof of enforcement. No real account or live
Antigravity turn was used in the fixture verification.

The outer process limit is 30 minutes. Output, including diagnostics, is bounded
to 4 MiB; the final text is at most 64 KiB. Missing tooling or unsupported help
flags leave the reservation retryable. After dispatch, interruption, cancellation,
failure or an invalid receipt holds the task for reconciliation, with no automatic
replacement or fallback. Antigravity's current model is used; this route neither
changes global defaults nor selects another model on failure.

## HappyHerd

```sh
oxbell worker start --via happyherd --project example --task review-1 --provider codex --json < brief.txt
oxbell worker status --via happyherd --project example --task review-1 --json
oxbell worker result --via happyherd --project example --task review-1 --json
oxbell worker accept --via happyherd --project example --task review-1 --json
```

`--provider` is required only on start. This selects a HappyHerd engine; it is
distinct from direct `--via codex`. Use `happyherd session --help` for supported
providers and its installation's authentication requirements. The OxBell project
is a local task binding, not a HappyHerd account Project assignment.

Creation saves the selected worker and machine, and sending uses a saved message
ID. Repeated starts use that worker and message identity. Creation with an
uncertain response cannot be repeated automatically. A missing executable leaves
the reservation retryable. A `success: false` receipt never confirms queueing;
retry uses the same worker and message ID, without creating another session.

`queued` confirms only the send receipt. `resultAvailable: true` means the worker
published its bounded private result file, as instructed by the controller. It
does not prove the remote session stopped or the work passed review. Result
delivery is recorded separately; acceptance archives only the saved worker.
Interrupting the local CLI may leave a HappyHerd session running. Inspect that
exact session with HappyHerd before recovery; do not archive by workspace alone.

## Saved status and recovery

`worker status` starts no provider or PM and does not send or archive anything.
It reports saved state, session ID, `resultAvailable`, and the result text when
available. Treat the text as private, unreviewed data. The same route, project,
task, workspace and PM binding must remain intact across CLI restarts. Changes
are refused. Use the original task ID for retries and a new ID only for new work
or after reconciling uncertain effects. `result` sends once to the original PM;
`accept` remains an explicit decision after delivery.

Verification uses executable stand-ins and private temporary homes, covering
actual dispatch, persisted retries, missing commands, cancellation, malformed
receipts, owner changes and queued-versus-completed reporting. It does not prove
live sign-in, provider availability, sandbox enforcement or hosted behavior.
