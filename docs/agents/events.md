# Events, workflows and reads that never write

Work that follows from a change belongs to the change. A save publishes what happened; handlers react as durable workflow steps; anything due later is a workflow that sleeps until then. Nothing is done "on the way" by a page load, and nothing is found later by a sweep.

## A read never writes

Loading a page or calling a GET procedure changes nothing: no backfilling, no "create on first visit", no marking seen, no materializing derived rows.

- Every GET procedure runs inside `readingOnly` (`packages/db/src/read-only.ts`, wired in `packages/api/src/orpc.ts`). The database client refuses a writing statement (by verb, or a data-modifying CTE) before it is sent. Tests and development throw `WriteInReadError`; production logs `write_in_read` and lets it through, so a missed path is found without breaking the page.
- Wrap any other read path the same way: `readingOnly('page.dashboard', () => load())`.
- A record of the request itself (API key last used, a flag exposure, an error report) opts out with `notReading(() => …)`. Never use it for a change to the data.
- Not `begin read only`: a read may take `FOR SHARE` row locks, which a read-only transaction refuses. Advisory locks are refused in a read as well ([database.md](database.md#no-advisory-locks-in-reads)).
- A read that must name something not stored yet gives it a stable id (a hash of its natural key); the save that acts on it stores it under that id first.

## Publish what happened

- Event names and payloads are in `packages/api/src/events/catalog.ts`: past tense (`apiKey.expirySet`), ids plus the few facts a handler needs, plain JSON.
- A procedure calls `publishEvent(name, payload)` after its write has committed: after `inTransaction` returns, never inside the callback. An event for a rolled-back write starts work on rows that do not exist.
- Every domain event also fires its content-free analytics event from the same place ([observability.md](observability.md)).
- The procedure does not know who reacts. Do not call the reaction inline, and do not leave it for a read or a cron to notice.
- In tests nothing delivers events; assert on `takeUndeliveredEvents()`.

## One map, durable handlers

`packages/api/src/workflows/event-handlers.ts` is the one map from each event to its named handlers. Each published event starts one `eventWorkflow` run (Vercel Workflow), and each handler is a step of its own: retried alone, and a failure names it.

A handler:

- is idempotent. A retry or a duplicate event changes nothing: make the write conditional (`where isActive and expiresAt <= now`) or unique on a natural key (subject + kind + period, `on conflict do nothing`), and pass `event.id` as the idempotency key to outside services;
- reads the rows as they are now, not as the event described them;
- stays thin: logic lives in a service in `packages/api`, loaded inside the handler.

## Later is a schedule

Work due on a date (an expiry, a trial's end, a reminder day) is a schedule per subject (`packages/api/src/schedules/`): a row in `schedules` and a chain of workflow runs that sleeps until the date, reads the facts again when it wakes, does the work and asks when it is due next.

- Add the kind to `schedules/kinds.ts`, and in `schedules/run.ts` give it two functions. `due` returns when each subject is next due, read from the subject's own rows so the date has one source. `run` does the work for one subject inside the schedule's transaction; slow work (a model, another system, an event to publish after commit) is `work` instead, which runs outside any transaction. Both are idempotent.
- Every save that can move the date publishes an event whose handler calls `syncSchedules(organizationId, kind)`. It writes, moves or removes the rows and starts a chain for each new one. Such a handler goes in `inlineHandlers` (`workflows/event-handlers.ts`): it runs where the event was published, and an event with nothing else to do starts no workflow. One that fails goes to the workflow and its retries.
- The row's token names the live chain. An earlier date writes a new token and starts a new chain, and a run holding an older token stops at its next wake. A later date keeps the chain, which wakes, sees the date ahead and sleeps again.
- A run stays on the release (deployment) that started it. No run sleeps longer than a week (`scheduleHopMs`): after the sleep it starts the next run with `deploymentId: 'latest'` and ends, so an old release only hands over. The workflow's name, file and arguments (`scheduleWorkflow`, `workflows/schedules.ts`) are that hand-over's contract: change them like an API.
- Every wake stamps `startedAt`, the chain's last sign of life. The cron's reconciliation (`/api/cron/schedules`, `reconcileSchedules`) starts a schedule no host started (a script, a seed) and restarts a chain that has been silent for a day past its date or its week, reporting that as `WORKFLOW_RUN_LOST`. The usual cause is a deleted deployment ([releases.md](releases.md#deployments-carry-sleeping-runs)).
- Tests have no workflows: `syncSchedules(…, null)` writes the rows, then `runDueSchedules(organizationId, now)` does what is due at a given time (`packages/api/tests/schedules.test.ts`).

The example: `apiKeys.create` and `apiKeys.update` publish `apiKey.expirySet`; its inline handler syncs the `apiKeys.expiry` schedule. When the key is due its chain calls `expireApiKeyIfDue`, which matches only a key that is still on and due, and publishes `apiKey.expired`.

## Crons, triggers

- A cron is for truly periodic work (a digest at a local time, polling a vendor, expiring what nobody answered) and for backstops. Nothing may wait on a cron for less than its interval: the template's runs once a day on Vercel's free plan; work due sooner is an event or a schedule.
- A pass that re-derives what a save already knew ("find the rows that changed") is a sweep. Publish an event from the save instead.
- A reconciliation may back the events up, at most once a day: it repairs what it finds and reports every repair as an error, because a repair means an event path is broken.
- Keep business logic out of database triggers and `pg_cron`: it cannot be tested, retried or seen with the rest.

## Running it

- Workflows live in `packages/api/src/workflows`, shared by both hosts. Workflow functions only orchestrate (steps, `sleep`); everything with I/O is a step. Keep a workflow's file and name: they are its id, and a sleeping chain hands over to the next run by that id.
- Each host calls `wireWorkflows()` (`workflows/wire.ts`) at start: the web app from `instrumentation.ts`, where `withWorkflow` in `next.config.ts` compiles the workflows; the API server from `main.ts`, where `bun run build` (`workflow build`) makes the bundle ([server.md](server.md)). The proxy matcher skips `/.well-known/workflow/`.
- On Vercel runs show under the project's Workflows tab. Elsewhere they are files under `.workflow-data` in development, or rows in Postgres with `WORKFLOW_TARGET_WORLD=@workflow/world-postgres` (the API server).
- Tests: `packages/db/tests/unit/read-only.test.ts`, `packages/api/tests/events.test.ts` (database parts need `TEST_POSTGRES_URL`). After changing a workflow, run the built app, make the save and watch the run finish.

## Backstops and what stays periodic

- A reconciliation may back the events up, at most once a day. Each thing it repairs is reported as an error with a code (`EVENT_MISSED`, `SCHEDULE_MISSED`), because a repair means an event path is broken. Work that is the pass's own job is not a repair and is not reported.
- Outgoing webhooks wake from the save that changes the data: an event in its transaction, delivery that reads what changed since a cursor, retries on a per-tenant schedule, and an hourly reconcile that reports what it had to send. No every-minute pass and no outbox table.
- A big import (a directory of tens of thousands of people) runs one page per workflow step with the run's state saved, so a failed step resumes where it stopped. Its writes are set-based, never a query per row. Test it at that size.
- Keep a short written list of what stays periodic on purpose (digests, vendor polling, lease recovery, the warm ping), so nobody turns it into events.
- Publishing after commit from inside an auth library's own transaction is not possible: publish once that call has returned.
