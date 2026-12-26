---
name: project-setup
description: Sets up a new or existing app built from this template to run itself with Claude. Covers the Claude project's rules, merge checks, production releases, iPhone builds and TestFlight, scheduled runs (triage, burn-down, dependencies, upkeep, regression), stress tests and a scheduled cleanup of the Mac. Use when starting an app from the template, or when asked to add schedules, faster checks, a release workflow, iPhone builds, TestFlight or Mac cleanup to one.
---

# Project setup

Takes an app from "cloned" to "merges, releases and looks after itself". `install.ts` copies tested scripts, workflows, skills and guides into the app with its own names filled in. This file is the order to do it in, and what only the owner can decide.

Set up one part at a time, prove it works, then start the next. A schedule over checks that don't pass yet only makes noise.

| Part | What it adds | Needs |
| --- | --- | --- |
| `checks` | `bun premerge`, `bun pr:merge` and `bun regression`: checks that skip what already passed, throwaway test databases, the issue format, migration numbering | Postgres 16 or 17 where tests run |
| `release` | A merge to `main` migrates, deploys only when the web app changed, probes production, and opens an issue when it fails | `checks` |
| `ios` | The simulator queue, one line shared by every project on the Mac, warm builds, screenshots, archives, automatic TestFlight, and the cleanup | `checks`, `release`, a Mac |
| `cleanup` | `bun mac:cleanup`: clears this project's old builds, dependencies, simulators and test results from the Mac every three days | a Mac |
| `stress` | `bun stress`: made-up cases by the hundred from repeatable seeds, a guide to writing them, and a skill that fixes what they find | `checks` |
| `schedules` | Skills for daily triage, burn-down, weekly triage, dependency updates, full regression and weekly upkeep | `checks` |

Needed parts are added by themselves.

## 1. Ask once

Read the repository first, then ask only for what it doesn't say:

- Is it new? Then start with `docs/agents/new-app.md` in the template: `bun new-app` makes a renamed copy, and seacloud gives it a database, sign-in, events and an address.
- Is the repository public or private? Check with `gh repo view --json visibility`.
- Is there an iPhone app, and a Mac that stays awake?
- Who gives the go on production, and in which time zone do they live?
- Which schedules do they want? Each one costs credits every week.

## 2. Install

Write the answers to a file outside the repository:

```json
{
  "app": "Acme",
  "host": "www.acme.com",
  "owner": "Sam",
  "repo": "acme/acme",
  "runner": "github",
  "timeZone": "America/New_York",
  "visibility": "private",
  "bundleId": "com.acme.ios",
  "appleTeam": "ABCDE12345"
}
```

- `runner` is `self-hosted` only for a private repository with its own Mac. The installer refuses it on a public one. With `release` it adds `scripts/release-runner/` (Linux runners in a VM on the Mac); release jobs stay on GitHub's runners until a repository variable moves them, so it can be switched back in one command.
- `bundleId` and `appleTeam` are only for `ios`. `macCheckout` is the checkout on the Mac when it isn't `src/github.com/<repo>`.

```
bun .claude/skills/project-setup/install.ts --config <file> --parts checks --dry-run
bun .claude/skills/project-setup/install.ts --config <file> --parts checks
```

It never overwrites a file that differs. It names each one, and you merge it by hand or pass `--replace <path>`. It ends with the steps it can't do. Do those, run `bun format:fix`, and open one pull request per part. Pass every part you already have when adding one later, so the guides agree.

An app that wasn't cloned from this template: copy this folder into its `.claude/skills/` first, and expect to adapt `scripts/checks/list.ts` and the workflow's migration step.

## 3. The parts, in order

1. **Claude project.** Fill in [the project instructions](references/project-instructions.md) and give them to the owner to save. Offer the connectors listed there.
2. **`checks`.** Edit `scripts/checks/list.ts` so it names what passes today. Proof: `bun premerge` passes on a branch, and a second run says "unchanged". Make the labels `priority:p0` to `priority:p3` and an `area:` for each part of the app.
3. **`release`.** Follow "Turning it on" in the installed `docs/agents/production.md`, in that order, with the owner's go for each step. Proof: one merge migrates, deploys and passes `bun check:deploy`; a docs-only merge deploys nothing.
4. **`ios`.** Follow [the iPhone part](references/iphone.md). Proof: `bun ios:test` passes twice, the second time without a full rebuild, and a merged change reaches TestFlight.
5. **`cleanup`.** Show the owner `bun mac:cleanup --dry-run`, then install its schedule.
6. **`stress`.** Pick the code where the order of events matters most (syncing, retries, imports, balances) and agree on the rules that must always hold. Proof: the test catches a bug put there on purpose, then passes `bun stress`.
7. **`schedules`.** Follow [scheduled runs](references/schedules.md). Proof: each run done once by hand, with a reply worth reading.
8. Add a line per installed guide to `docs/agents/README.md` and `CLAUDE.md`.

## The owner's go

Ask, each time, before: provider settings, keys or domains; switching production deploys over; the first migration a workflow runs; installing anything that runs by itself on the Mac; creating a schedule; anything a real user would see. Never ask for a key in chat: the owner sets it with `sc secret set`.

## Improving this skill

When an app finds something better, bring it back here without that app's names, ids or data. Files in `assets/` hold blanks like `{{APP}}`, and `{{#IOS}}…{{/IOS}}` keeps a passage only when that part is installed. This repository is public. `bun test ./.claude/skills/project-setup` installs every kind of setup into a throwaway folder and checks the result.
