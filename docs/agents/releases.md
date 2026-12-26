# Releases and dependencies

How a build reaches production, how it comes back, and how dependencies change. Seacloud deploys each merge to `main` by itself; there is no release workflow to keep.

## What a merge does

1. Seacloud builds the commit, applies its migrations and starts the new version beside the old one. The old one still runs against the migrated tables, so a migration must work with both.
2. Visitors move over once `/api/health` answers 200. When a build, a migration or the health check fails, the old version stays. `sc deploy list --project <name>` says so, and `sc logs read` has the reason.
3. `bun check:deploy <url>` then sends one request to every kind of route: a static page, a rendered page, the API, a cron (expect its auth refusal), the webhook (expect its signature refusal), MCP, sign-in, a database read and a page that loads an external package. Add a probe with each new kind ([bun.md](bun.md#changing-the-hosted-runtime)).

## The build proves itself

- Local suites and `next start` can pass while production fails, because the deployed server has only its traced files. Two real cases: a runtime switch after which `stripe` and `jose` could not load, and a root `"type": "module"` traced into the CommonJS proxy, after which every `/app` request failed with `ERR_REQUIRE_ESM`.
- `bun run check:trace` runs at the end of every build and loads every route, page, the proxy and instrumentation from only their traced files, so that class of failure stops the deployment before it goes live.
- `"type": "module"` lives in `apps/web-app/src/package.json`, never in the app's root `package.json`, for the reason above. Config files name their format in the extension (`.ts`, `.mjs`, `.cjs`).
- Prove a new build-time check on a real production build. The build machine differs from yours: its temp folder can be another filesystem, so a hard link fails with `EXDEV` and a copy is needed.

## Rollback

- Judge a release and a rollback by the deploy probes and the app's own events and exceptions; a quiet log only means no traffic.
- `sc deploy rollback` brings the previous version back. Practise it before it is needed.
- After rolling back, revert main at once. The rolled-back build is older than the schema, and jobs that check the schema version skip until main catches up.

## Sleeping runs cross a deploy

- A sleeping workflow run is rows in Postgres and wakes on whatever version is live. Waking replays the workflow's code against the steps it recorded, so a workflow's file, function name and steps change like an API: add beside the old one, and remove the old one after a week, when no run is left on it.
- A run lost that way is found: the schedule reconciliation restarts every chain that has been silent for a day past its date or its week (`WORKFLOW_RUN_LOST`).

## Build memory

- Measure the build machine (memory, swap, free disk) before tuning. Size a swap file to the free disk; one that fills the disk kills the build.
- Upload source maps to error tracking after the build has exited, then delete them. Uploading inside the bundler hook holds them while the build still holds its own memory.
- A route that traces the whole app (an image or share-card route that imports app code) makes every route's trace large. Keep such a route's imports narrow.

## Dependencies

- Audit versions regularly. Take security fixes promptly and safe minor versions together in one pull request. Hold a minor that breaks types, with a note naming the error.
- Every patched package has a guard test that fails when the patch did not apply: look for the patched function by name (`packages/db/tests/unit/driver-patch.test.ts`). Re-make the patch on each bump and check whether upstream still needs it ([database.md](database.md#the-driver-and-its-patch)).
- After a bump, remove `node_modules` and reinstall before trusting typecheck or tests. An incremental install can leave the old version linked in a workspace, and the tests then pass against a driver you no longer ship.
- Install with the pinned Bun version ([bun.md](bun.md#one-version)); a newer Bun can rewrite the lockfile in a form the pinned one cannot read.
- Read the changelog for behavior that tests pin, not only for breaking changes.
