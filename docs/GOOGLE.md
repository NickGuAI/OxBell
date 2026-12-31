# Google in OxBell

The default `oxbell setup` installs gwscli when it is missing and runs its sign-in itself: see [Onboarding](ONBOARDING.md), step 5.

```text
First install → oxbell google setup → operator configures Cloud + OAuth
              → oxbell setup --credentials FILE → operator consents → Hub
Comment error → oxbell google doctor → version + account + read checks → next step
```

## First-install checklist

`oxbell google setup [--project PROJECT_ID]` prints an offline checklist and
console links. Select the project owning your OAuth client, then enable these
services there:

| Product | Product API | Companion service |
| --- | --- | --- |
| Drive | `drive.googleapis.com` | `drivemcp.googleapis.com` |
| Docs | `docs.googleapis.com` | `docsmcp.googleapis.com` |
| Sheets | `sheets.googleapis.com` | `sheetsmcp.googleapis.com` |
| People | `people.googleapis.com` | Same service |

Create a Desktop OAuth client with the agent option selected. For an External
testing app, include your account as a test user. Keep the downloaded JSON local.
Google also offers a personal-mode path in its [official guide](https://developers.google.com/workspace/guides/workspace-cli#quick-setup-personal-mode).
Cloud project selection, service activation, access grants and browser consent
are your decisions. OxBell does not perform them.

Run `oxbell setup --credentials /path/to/client_secret.json`. If the CLI reports
no configured client and no file was supplied, setup opens `gwscli auth setup`
in the terminal to ask for the file. Google's confirmation controls client
replacement, which clears earlier tokens. Grant renewal does not re-register
the client. Node.js 20 users must install the official binary or upgrade Node.js;
the npm launcher requires Node.js 22+.

## Diagnose a comment failure

```sh
oxbell google doctor --json
# Before a Hub exists, select a Google Doc you may read:
oxbell google doctor --account you@example.com --file DOCUMENT_ID --json
```

This reports the installed `gwscli` version, checked account, command discovery
through `--help`, Docs read and Drive comment read. Without a saved Hub or `--file`,
comment reads are **not-tested**.
No document text, comment bodies, tokens or client JSON are printed. No comment
is created; a passing read check does not prove write access or anchoring.

| Result | Next action |
| --- | --- |
| `not-installed` | Install the official `@googleworkspace/gwscli`, not the similarly named `gws` tool |
| `not-configured` | Follow `oxbell google setup`, then supply the downloaded client file |
| `service-disabled` | Check both service columns above in the OAuth client's project |
| `missing-scopes` | Inspect `gwscli auth status`; use the command-specific sign-in below |
| `wrong-account` | Stop and select the intended account yourself; OxBell does not switch it |
| `no-access` | Check file permissions and organization policy; service activation does not grant document access |
| `unsupported-command` | Capture `gwscli version`; inspect the failed command with `--help` and `--schema`, then follow the official update guide |
| `unsupported-file` | Use a native Google Doc for the Hub; API activation cannot add comment support to other file types |

The adapter was built against `1.0.24.1047115588`. No older minimum version for
native comments is verified. Fixtures cover that adapter contract and errors
from an incompatible CLI or service, such as an unknown `insertComment` request;
they do not certify older binaries or a real Cloud project. After an update,
run doctor again. If a write may have happened, inspect the original thread and
keep pending receipts; an upgrade is not permission to replay it.

Owner binding checks `docs update_doc --help` before saving write intent. A
`google-preflight` failure creates no pending receipt: fix the command or service,
then run `oxbell access bind-owner` and `oxbell setup`. This discovery cannot prove
that the native `insertComment` request will be accepted. A rejection or lost
response after dispatch still keeps the pending receipt and blocks automatic
retry; no account identity is inferred from an existing comment.

## Comments and anchors are separate capabilities

| Operation | Supported route | Limit |
| --- | --- | --- |
| Read threads | `gwscli drive read_file_content --includeComments` | Docs, Sheets and Slides; unsupported file types return `commentsNotSupported` |
| Reply to a known thread | `gwscli drive add_comment_reply` | Requires a comment ID and write authorization; does not create a text anchor |
| Native Docs anchored comment | `gwscli docs update_doc` with Docs `insertComment` and a tab/range | Used by OxBell's owner binding; depends on native Docs request support |
| Drive REST `comments.create` | File-level comment, optionally application-defined anchor data | Workspace editors treat custom Drive anchors as unanchored; not a substitute for native Docs anchoring |

Sources: [Drive read comments](https://developers.google.com/workspace/drive/api/reference/mcp/tools_list/read_file_content),
[Drive reply](https://developers.google.com/workspace/drive/api/reference/mcp/tools_list/add_comment_reply),
[current Docs requests](https://developers.google.com/workspace/docs/api/reference/rest/v1/documents/request),
[Drive anchor constraints](https://developers.google.com/workspace/drive/api/guides/manage-comments).
The current Docs reference includes native comments. The Drive anchoring limit
does not establish whether a particular installation supports native Docs writes.

## Optional Stagehand console helper

Manual path: `oxbell google setup --project PROJECT_ID` works without a browser
dependency. The optional [helper](../packages/oxbell/bin/google-console.mjs)
ships with OxBell. Use a new, trusted directory for its separate dependency:

```sh
mkdir oxbell-console-helper
cd oxbell-console-helper
npm install --ignore-scripts @browserbasehq/stagehand@4.5.0
oxbell google console --project PROJECT_ID --open
```

Use Node.js 22.18 or later and install Chrome first. This uses Stagehand 4's
[local browser API](https://docs.stagehand.dev/v4/configuration/browser) for
navigation only. It imports the package from that directory after `--open` and a
terminal confirmation. A fresh local browser pauses before each known console
URL and closes on exit. It does not click buttons, inspect page content, collect
screenshots, read downloaded credentials, call a model, use Browserbase, or reuse
your Chrome profile. Complete account selection and settings yourself; if Google
blocks automation sign-in, use the printed links in your ordinary browser.
Live Cloud screens and browser consent are outside the offline test evidence.

```text
OxBell code ──► packages/oxbell/src/google ──► gwscli ──► Google's Workspace services
               (one module, typed results)    (Google's     Drive · Docs · Sheets · People
                                               official CLI)
                       │                          │
                       │ checks the account       └─ keeps the one sign-in of this OS user
                       └─ before its first call
```

Every Google call in OxBell goes through one module, [`packages/oxbell/src/google`](../packages/oxbell/src/google), which runs Google's official Workspace CLI as a subprocess. Nothing else in OxBell talks to Google.

## Which tool

| | |
| --- | --- |
| Tool | `gwscli`, Google's official Google Workspace CLI ([guide](https://developers.google.com/workspace/guides/workspace-cli)) |
| Install | `npm install -g @googleworkspace/gwscli` (Node.js 22 or later), or Google's install script from the guide |
| Built against | `gwscli version` → `1.0.24.1047115588`, npm launcher `1.0.0` |
| Not used | `gws`, from [googleworkspace/cli](https://github.com/googleworkspace/cli): a community project that its README says is not an officially supported Google product. `gog`, the tool HappyHerd uses. |

The npm launcher downloads the gwscli program from `dl.google.com` and updates it at most once a day. gwscli reads its command list from Google's servers. A newer gwscli can change a command, so OxBell's tests pin the command lines that 1.0.24 accepts.

## How you sign in

You do this once, in your own terminal. `oxbell setup` does steps 2 and 3 for you: it installs gwscli when it is missing (`npm install --global @googleworkspace/gwscli`), runs `gwscli auth setup` when you give `--credentials FILE`, and then the sign-in below, unless a sign-in for the same account already works. The sign-in opens a browser and waits, so it cannot run unattended; with `--json`, its prompts go to standard error and the result to standard output.

1. Complete the first-install checklist above, including the companion MCP services.
2. `gwscli auth setup --oauth_client_file=/path/to/client_secret.json`, or `oxbell setup --credentials /path/to/client_secret.json`
3. Sign in for exactly the commands OxBell runs:

   ```sh
   gwscli auth login "people get_user_profile" "drive search_files" "drive get_file_metadata" "drive get_file_permissions" "drive create_file" "drive download_file_content" "drive copy_file" "drive trash_file" "drive read_file_content" "drive add_comment_reply" "docs read_doc" "docs update_doc" "sheets get_values" "sheets update_values"
   ```

   This asks for these scopes (from `gwscli auth login ... --print-scope-only`): `documents.readonly`, `drive.file`, `drive.metadata.readonly`, `drive.readonly`, `spreadsheets`, `spreadsheets.readonly`, `userinfo.profile`, and `documents` for `docs update_doc` (the scope its `--show-scopes` recommends besides `drive.file`), which setup uses to fill in the Hub. If you signed in before `docs update_doc` joined the list, sign in again with the line above: until you do, copying the Hub stops at a sign-in step, and the next setup run finishes it.

   `drive get_file_permissions` lets [credentials](CREDENTIALS.md) check that their folder and Sheet are yours alone. It adds no scope: the list asks for the same scopes with it as without it (gwscli 1.0.24, `--print-scope-only`). If you signed in before it joined the list, run the line above once more, in your own terminal, before your first `oxbell credentials` command. Rerunning `oxbell setup` does not do this for you while your earlier sign-in still works.

gwscli keeps one signed-in Google account per OS user and has no `--account` flag. So OxBell checks the account instead of choosing it: before its first call, it asks gwscli who is signed in (`people get_user_profile`). If that is not the account OxBell uses, OxBell runs nothing and says so. If OxBell has no account selected, it runs nothing at all. You select it once, with `oxbell drive ensure --account EMAIL`, and OxBell saves it with its folder. `oxbell setup` counts Google Workspace as ready when gwscli names the signed-in account.

## The OxBell folder

OxBell keeps its files in one folder named `OxBell` at the top of your My Drive. You do not choose it. `oxbell drive ensure --account EMAIL` finds or creates it and saves it; `oxbell drive show` prints the saved folder without calling Google.

```text
saved folder for this account? ──yes──► still a folder, not in the trash? ──yes──► use it (no search)
        │ no                                      │ deleted or in the trash
        ▼                                         ▼
search the top of My Drive: folders named "OxBell" that you own, not in the trash
        ├─ none ──────► create it ──┐
        ├─ one ───────► use it ─────┴──► save { account, id, name }
        └─ two or more ► stop: list them, change nothing, ask you to keep one
```

Running it again finds the saved folder by ID and changes nothing, even after you rename or move it. If checking the saved folder fails for another reason (no access, a rate limit, sign-in), OxBell stops and keeps it.

## What OxBell stores

In `google/drive-folder.json` in the OxBell home (`~/.oxbell`), a file only you can read: the Google account OxBell uses and the OxBell folder's ID and name, for example `{ "account": "you@example.com", "id": "1AbC…", "name": "OxBell" }`. Other OxBell commands read this selection only through `readGoogleSelection(home)` in [`managedFolder.ts`](../packages/oxbell/src/google/managedFolder.ts): the account and the folder, or `not-set-up` until `oxbell drive ensure --account EMAIL` has saved them, or `failed` for a damaged file, which OxBell reports and never replaces.

In `google/hub.json`, also readable only by you: the Hub that setup copied into the OxBell folder, with its account, ID and whether its tabs are filled in, for example `{ "account": "you@example.com", "id": "1XyZ…", "filled": true }`. `oxbell hub ensure`, which setup runs, reuses it on every later run, and stops with its path when it is damaged ([the copy step](../hub/README.md#the-copy-step)). Other commands read it through `readHub(home)` in [`hub.ts`](../packages/oxbell/src/google/hub.ts). In `google/access-sync.json`, also yours alone: the Hub and the email addresses of the people `oxbell access sync` has seen mentioned on the README tab, so it adds each person once. No Google token or password: gwscli keeps the sign-in. OxBell does not change gwscli's own settings, including its usage reports to Google, which are on by default (`gwscli logging off` turns them off).

## What each operation runs

| OxBell | gwscli command | What OxBell reads back |
| --- | --- | --- |
| `drive.find`, `drive.list` | `drive search_files --query=… --excludeContentSnippets` | `files[]`, every page |
| `drive.get` | `drive get_file_metadata` | the file |
| `drive.createFolder` | `drive create_file --contentMimeType=application/vnd.google-apps.folder` | the folder |
| `drive.upload` | `drive create_file --filePath=… --disableConversionToGoogleType` | the file |
| `drive.download` | `drive download_file_content --destinationPath=…` | the saved path |
| `drive.copy` | `drive copy_file` | the copy |
| `drive.createDocument` | `drive create_file --textContent=… --contentMimeType=text/markdown`: Drive converts the Markdown | the Google Doc |
| `drive.trash` | `drive trash_file --fileId=…` | empty success, returned by the adapter as `{ id }` |
| `docs.read` | `docs read_doc` | `content` |
| `docs.update` | `docs update_doc`, one `--requests` per `documents.batchUpdate` request | the replies |
| `docs.listComments` | `drive read_file_content --includeComments` | `commentThreads[]` |
| `docs.reply` | `drive add_comment_reply` | the reply |
| `sheets.read`, `sheets.write` | `sheets get_values`, `sheets update_values` (one `--values` per row) | `values`, the update result |

Failures come back as one of: `no-account`, `not-installed`, `not-signed-in`, `wrong-account`, `no-access`, `rate-limited`, `not-found`, `needs-approval` (gwscli asked for a confirmation; OxBell closes its input and never answers one), or `failed`. gwscli exits with 1 for every failure, so OxBell reads the kind from its error text.

The trash operation moves a file to Drive’s trash; it does not permanently delete it.
Its input and empty response follow Google’s [trash_file reference](https://developers.google.com/workspace/drive/api/reference/mcp/tools_list/trash_file).
The adapter preserves permission, rate-limit and approval failures. It never answers an approval prompt.

## Who wrote a comment

```text
New Hub: oxbell setup → one OxBell-agent: comment on README
                     → signed-in Google write response → private owner identity receipt
Each pass: current README access list + comment author → allow or skip
Older Hub: oxbell access bind-owner [--json] → the same binding step, explicitly
```

Setup binds the owner's stable Google user ID from that write response, never
from an existing comment or its display name. The private receipt,
`google/owner-identity.json` in the OxBell home, ties the account and Hub to that
user ID and the setup comment's IDs. A saved binding is reused. The watcher
never creates or repairs this binding. Rerunning setup does not retrofit older
Hubs: run `oxbell access bind-owner [--json]` explicitly. This also applies when
the first setup bind failed before issuing its Google write and left no receipt;
a successful setup rerun can still leave that Hub unbound.

Use a real, private OxBell home, with no symlink in its path or any parent
directory. A symlinked path can fail receipt reads even when no receipt exists;
use the resolved path to the same home, keeping its state in place.

On `owner-identity-uncertain`, preserve the pending receipt and inspect the
README setup comment directly to reconcile whether the write happened. This
version has no supported recovery for a pending binding. Seeing a comment
cannot prove the owner identity or promote the receipt. Do not hand-edit or
delete it, guess an identity, or retry the write; setup and the watcher cannot
recover it automatically.

The authenticated bound account always remains enabled. A different Google user
resource cannot use the owner's label to impersonate it. Guests need native
people chips on one owner-bearing **Who can trigger my agents?** paragraph (or
the exact legacy owner-chip line after **Who may trigger agents**). Ambiguous or
missing configuration enables only the owner. Plain names, editable contacts,
pasted email addresses and unrelated mentions grant nothing.

The watcher verifies a guest's Google user resource against a Google People
profile with verified ACCOUNT, PROFILE or DOMAIN_PROFILE email metadata, then
intersects that proof with the current chips. The optional profile adapter
uses already-installed `gog` and existing account authorization; unavailable
capability or scopes deny the guest without blocking owners or adding permissions.
Proof is refreshed in memory, never persisted as a new allowlist. `access sync`
is read-only. See [Hub comment replies](HUB-WATCH.md#who-triggers-work).

## Live verification scope

Real macOS setup evidence on a private Hub covers the signed-in profile,
folders, Hub Doc filling including a person mention with email, tab reading
and a real comment. The profile name matched the listed README person mention.
These checks do not establish live owner-binding acceptance or the complete
comment-to-reply journey. Sheets writes, the full Drive comment output, live
error cases and sign-in reuse across every command are outside that evidence.
