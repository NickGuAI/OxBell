# OxBell

OxBell is the open-source edition of OldBlue and HH Hub: a super agent, project managers and a Google Docs Hub. It uses the existing Hub layout as a reusable [Hub template](hub/README.md), with no real project data. It runs independently of HappyHerd and needs no private source Doc.

[**Install ↓**](#install) · [How it fits](#how-the-pieces-fit) · [Static walkthrough](docs/assets/walkthrough-static.png)

![Illustrative animation: a launch-plan comment reaches its project manager, a worker finds missing checks, and the manager accepts the result and replies in the original thread.](docs/assets/walkthrough.gif)

Fictional example, not a live recording. Silent, 14 seconds, plays once. [View all four steps without animation.](docs/assets/walkthrough-static.png)

<details>
<summary>Walkthrough text alternative</summary>

1. On a project's Hub page, leave the comment “Review the launch plan.”
2. The project manager writes a scoped brief: check for missing steps and return a short list. A fresh worker starts on that task.
3. The worker returns three missing checks: an owner, a target date and a success check.
4. The original manager checks and accepts the result, then replies in the same comment thread: “Add an owner, a date, and a success check.”

This shows one supported path. The manager can answer directly when no worker is needed, request corrections from the same worker, or use independent review according to risk. See [Hub comment replies](docs/HUB-WATCH.md).

</details>

## Install

Use Node.js 24 on macOS or Linux. Install [OxBell v0.0.1](https://github.com/NickGuAI/OxBell/releases/tag/v0.0.1) from GitHub Releases.

```sh
npm install --global --foreground-scripts https://github.com/NickGuAI/OxBell/releases/download/v0.0.1/oxbell-0.0.1.tgz && oxbell setup
```

The [earlier preview's release notes](https://github.com/NickGuAI/OxBell/releases/tag/v0.0.0-next.2) include a link to copy the blank Hub. Setup creates a Hub for you, so you can skip the manual copy.

<details>
<summary>Install from npm when published, or build from source</summary>

From npm, if v0.0.1 has also been published there

```sh
npm install --global oxbell@0.0.1 && oxbell setup
```

From a clean checkout at the repository root

```sh
npm ci
npm pack --workspace oxbell
npm install --global --foreground-scripts ./oxbell-0.0.1.tgz && oxbell setup
```

</details>

The install command continues into setup in the same terminal. Setup guides your engine installation and sign-in, connects Google, creates the Hub and OldBlue, and schedules comment checks and memory maintenance. It then offers private GitHub archive setup and asks separately whether to upload memory. You can skip that archive step and keep local memory with Drive backup.

Open the Hub link and leave your first request on **Projects**. To continue an interrupted installation, run `oxbell setup` again. See [onboarding](docs/ONBOARDING.md) for the complete flow.

On the **development branch, pending a release**: [Google comment help](docs/GOOGLE.md#diagnose-a-comment-failure) · [Common Rules](docs/COMMON-RULES.md) · [Antigravity and HappyHerd workers](docs/OPTIONAL-WORKERS.md). These additions are not in the v0.0.1 install above.

## What OxBell does

- **OldBlue, the super agent.** One per installation: it answers on your Hub, a Google Doc, creates a manager for each Project and routes work between them.
- **A manager per Project.** It keeps the Project's context, takes your comments on the Project's page and answers in the same thread.
- **Short-lived workers.** A manager starts one per task, from a written brief. A worker starts fresh, continues on the same task for corrections, and is accepted explicitly by its original manager.
- **Project preferences.** Tell the manager “From now on, include sources.” It applies the preference to the current request and future owner requests on that Project. [See how to change it or make a one-time exception.](docs/MEMORY.md#project-preferences)
- **A memory that carries over.** OldBlue and each manager keep their own memory in local Markdown files. The Hub check backs it up to your Google Drive.

[**BEAM-128K · 80 questions**](docs/BEAM.md) · OxBell passed **54/80** questions at Pass@3, one more than Claude Code with the full history (**53/80**), and used **82.1% fewer tokens per answer**. Both used Claude Opus 5.5.

## Optional UWA and scheduled maintenance

OxBell uses Google Workspace, an OxBell Hub, and Drive backup by default. Interactive `oxbell setup` asks separately whether to configure UWA for a private GitHub repository and whether to allow ongoing memory uploads. When enabled, uploads go only to the selected private repository for the chosen labels.

After setup, Observer runs daily at 12:30 local time, and weekly maintenance runs on Monday at 16:30 local time. After reflection, weekly maintenance archives only the saved UWA repository and allowed labels if explicitly opted in for ongoing uploads, then cleans up memory, and backs up to Drive if a Google account is saved. Drive backup runs whenever a Google account is saved, independent of UWA.

## How the pieces fit

![Architecture: the Google Docs Hub holds comments, Global and Common Rules, and project rules. On your machine, the watcher and controller route work to OldBlue or a project manager. The manager briefs workers and accepts results. Rules guide roles but grant no permissions.](docs/assets/architecture.png)

The map includes Common Rules from the development branch, pending a release.

<details>
<summary>Architecture text alternative and code references</summary>

The **Hub in Google Docs** holds the Projects tab, each Project's page, Global Rules, role rules, Common Rules and Project Level Rules. Projects comments reach **OldBlue**, which coordinates projects and creates their managers. A comment on a Project's page reaches **its manager**.

On **your machine**, the Hub watcher and controller check access, load the current rules and project context, run the appropriate role, and post a verified reply in the original thread. The manager passes relevant constraints into a worker's brief, reviews the result and owns acceptance. Rules supply context; they do not add permissions.

**Common Rules** are operator-approved reusable procedures. Only approved entries whose scope and trigger match apply to the work; proposed, rejected and retired entries stay inactive. Current approved guidance reaches PM turns and worker dispatch or corrections. [Edit or adopt Common Rules.](docs/COMMON-RULES.md)

OldBlue and each manager have local Markdown memory. Native turns use Codex or Claude Code; Google's Workspace CLI connects to the Hub. Cron checks the Hub every minute and runs daily and weekly memory maintenance. The Hub check backs memory up to Drive. There is no OxBell account, server or daemon.

Implementation: [role instructions](packages/oxbell/src/native/onboarding.ts), [delivery and acceptance](packages/oxbell/src/native/delivery.ts), and [Hub watcher](packages/oxbell/src/native/watch.ts). The [illustration generator](docs/assets/render_walkthrough.py) draws these original assets using Python and Pillow; it is not a runtime dependency.

</details>

OxBell carries no HappyHerd runtime: no sync server, daemon, tracked sessions or account commands. One worker route can use a HappyHerd you install separately. [docs/RUNTIME-REUSE.md](docs/RUNTIME-REUSE.md) describes what OxBell took from HappyHerd and what was removed.

## Status

OxBell [v0.0.1](https://github.com/NickGuAI/OxBell/releases/tag/v0.0.1) uses the same [HH Hub template](hub/README.md) for setup and new project pages. Existing Hubs keep their layout.

The template was rendered in Google Docs. The [packaged journey](https://github.com/NickGuAI/OxBell/actions/runs/50937821076/job/157246083303) used simulated services. The [roadmap](ROADMAP.md#current-delivery) distinguishes that evidence from the earlier Mac trials and lists the remaining live work.

## Documents

| Document | What it covers |
| --- | --- |
| [docs/ONBOARDING.md](docs/ONBOARDING.md) | From install to your first reply, step by step, with the state and limits of each step |
| [docs/HUB-WATCH.md](docs/HUB-WATCH.md) | How Hub comments reach OldBlue and the managers, the state it keeps, and how to stop or recover it |
| [ROADMAP.md](ROADMAP.md) | The plan of record: requirements, task points and their state |
| [docs/COMMANDS.md](docs/COMMANDS.md) | Every command: what it does, its usage, its state in OxBell |
| [docs/RUNTIME-REUSE.md](docs/RUNTIME-REUSE.md) | What OxBell took from HappyHerd, and what was removed |
| [docs/PROVENANCE.md](docs/PROVENANCE.md) | What was imported from HappyHerd and removed, and how to verify it |
| [docs/GOOGLE.md](docs/GOOGLE.md) | Google through Google's Workspace CLI: sign-in, the OxBell folder, calls, limits |
| [docs/COMMON-RULES.md](docs/COMMON-RULES.md) | Development branch, pending a release: editable shared rules and approved reusable procedures |
| [docs/OPTIONAL-WORKERS.md](docs/OPTIONAL-WORKERS.md) | Development branch, pending a release: explicit Antigravity and HappyHerd worker routes and their limits |
| [docs/MEMORY.md](docs/MEMORY.md) | The memory of OldBlue and the managers: its layers, files and jobs |
| [docs/ARTIFACTS.md](docs/ARTIFACTS.md) | HTML artifacts as previews in your Vercel account, with comments |
| [docs/RESOURCE-GUARD.md](docs/RESOURCE-GUARD.md) | The CPU and memory guard for worker starts |
| [roles/README.md](roles/README.md) | OldBlue, project managers and workers |
| [skills/README.md](skills/README.md) | Why the runtime's role skills were removed, and where the native roles' instructions are |
| [hub/README.md](hub/README.md) | The Hub template and how it is copied |
| [docs/CI.md](docs/CI.md) | What CI proves for each task point, the guards on every change, and releases |

## License

MIT. See [LICENSE](LICENSE).
