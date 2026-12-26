# Checking and merging

One person owns this repository and doesn't review code, so the thread that opens a pull request takes it all the way to merged. A merge to `main` is a production release.

## The two commands

```
bun premerge && git push origin <branch> && bun pr:merge <number>
```

- Chain them with `&&`, never `;`: a check that fails must stop the merge.
- `bun premerge` merges `origin/main` into the branch, puts the branch's new migrations after main's (`scripts/migration-numbers.ts`), then runs the checks in `scripts/checks/list.ts`. A conflict outside `packages/db/drizzle/meta/` stops it: resolve it, commit, run it again. It refuses uncommitted changes.
- `bun pr:merge` refuses a draft, a description with no issue line, and a head that isn't the commit premerge checked. Then it squashes and checks that every finished issue closed. Seacloud then deploys by itself; `sc deploy list --project <name>` says whether it went live.
- Don't run premerge again only because `main` moved. The merge goes through unless it conflicts.
- `git push` runs `scripts/pre-push.ts`: a secret scan of the pushed commits and the typecheck, unless the same files already passed. Never `--no-verify`.
- One heavy command at a time: a push and a premerge together can use up a small machine's memory.

## When a check says "unchanged"

A check that passed on every file it reads isn't run again. Its key is a hash of those files, the platform and the Bun version. Premerge keeps keys on the machine, and `pr:merge` writes them into the squash commit (`Checked: app-tests <key>`), so every fresh clone knows what main has already proved.

- `bun premerge --all` runs everything. `SEAWATTS_RECHECK=enabled` ignores every key.
- What a check reads is its `reads` rule in `scripts/checks/list.ts`. Too narrow and a real failure is missed, so `bun regression` traces what each check really opens (Linux, with `strace`) and fails on a file the rule leaves out.
- "Unchanged" is not "passed just now". Say which it was in the pull request.

## Adding a check

Add one entry to `scripts/checks/list.ts`: a name, what it reads and its steps. `needsDatabase: true` gives each test process its own throwaway Postgres (`scripts/checks/test-postgres.ts`; 16 or 17 from `apt` or Homebrew). Then measure: a check that reads the whole repository runs on every merge.

## The issue line

The description has one of these, each on its own line:

```
Closes #12
Refs #12: <what is still to do>
No issue: <why>
```

GitHub closes only the first of `Closes #12, #13`, so each issue gets its own line.
