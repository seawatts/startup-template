# Observability

How the app is watched in production and measured in development. CLAUDE.md keeps one line per rule; this is the detail. Where the template already does a part, the section names the file; the rest is the rule to follow when that part is built.

## Where it goes
- Events, errors and AI calls go to the host the app runs on, so a person, an error and a call join on the same opaque ids. Seacloud keeps them; `sc event summary`, `sc event list`, `sc error list` and the same tools over MCP read them.
- Servers send OpenTelemetry log records to `OTEL_EXPORTER_OTLP_LOGS_ENDPOINT` (`packages/analytics/src/log-records.ts`): no key, and any receiver of the standard works. Records of one moment share a request, and a busy receiver gets them again.
- Pages use the script the host serves at `/_seacloud/events.js`; `BrowserEvents` in the root layout loads it only where the host has one (`auth.eventsPerson` says so) and signs who is signed in. It stores nothing in the browser and records no screen, click or input on its own. The app has no events API of its own.
- The command line tool sends `cli_*` events to the same address on the app's own site, with no email or code in them (`apps/cli/src/lib/events.ts`).

## Content-free
- Allowed in any event or error: opaque ids (user, workspace, session, turn), enums, counts, durations, booleans, versions. Not allowed: names, emails, message text, transcripts, prompts, model output, file names users chose, URLs with user data in their query.
- Event names are `object_verbed` (`link_created`, `signed_out`), declared in one catalog with the properties each may carry (`packages/analytics/src/product-events.ts`).
- Don't name a text property after a secret (`token`, `email`, `phone`): the receiver drops it whole.

## Errors
- Every surface reports: server routes and procedures, the browser, background workers, bots, scheduled jobs and workflow steps. Wrap each entry point (route handler, procedure middleware, job runner, bot event handler) so nothing reports by hand.
- Each report carries `service` (web, worker, bot), `area` (`rpc.badges.list`, `cron.digest`, `discord.voice`), `release` (git sha), a short machine `code` (`TIMEOUT`, `WRITE_IN_READ`, `PROVIDER_429`) and stack frames without the message.
- Group by service + area + type + code, so one cause is one group and a new group means something new broke.
- A daily triage routine files the new error groups as issues and asks for a fix thread for each ([error-triage.md](error-triage.md)).
- Report with `reportServerError(error, { area, code, service })` (`@seawatts/analytics/errors`): one `server.error` JSON line in the runtime log and one sent error grouped by `service:area:type:code`. Quoted text and a query's values are cut from its message. Requests that throw report through `onRequestError` in `instrumentation.ts`, grouped by route pattern; a procedure's unexpected error reports itself as `rpc.<path>` (`reportFailure` in `packages/api/src/orpc.ts`).
- A screen that breaks sends `screen_failed` with its type and digest. The digest finds the server's own error.
- Expected outcomes (validation errors, not found, forbidden) are not errors. Report them as events if they matter.
- A read that writes reports itself as `write_in_read` ([events.md](events.md)).
- A procedure or job still running near the platform's time limit reports itself as a timeout, because the platform's kill skips your catch.

## Product events
- Every user action fires a server event after commit and, where the moment is UI-only, a client event.
- Every domain event (the ones the workflow handlers listen to) also fires an analytics event, from the same place it is published.
- One map from mutation or domain event to analytics event; a check fails when a new mutation or domain event has no entry, or says why it is exempt (`packages/api/src/product-events.ts`; [analytics-internal.md](analytics-internal.md)).
- Server events go out after the response (`waitUntil`/`after`), never in the request path.

## Third-party and platform events
- Webhooks, OAuth callbacks, email sends and bounces, bot gateway events (Discord joins, leaves, commands), app installs and uninstalls are logged as content-free events with their source, type and outcome, including the ones the product ignores. That's how you find out a provider started sending something new, or stopped sending something you rely on.

## LLM and agent tracing
- One trace per turn (a user message and everything it caused). Spans:
  - each model call: provider, model, prompt version, input/output/cached tokens, cost, latency, time to first token, finish reason;
  - each tool or MCP call: tool name, outcome (ok, error, refused, timeout), latency;
  - retrieval: number of results and top score, not the text.
- Every LLM event carries the prompt version (a hash or release tag of the system prompt and tool catalog), so evals and live quality can be compared by version.
- Turn outcome is recorded once at the end: answered, refused, failed, interrupted, handed to a person.

## Agent quality loop
- Collect user feedback (thumbs, corrections), eval grades and automatic verdicts (an LLM judge or rule checks) as events on the turn.
- Keep an eval set in the repo. Every real failure that is fixed adds a case. Run it on prompt, model or tool changes and on a schedule, and link the run in the PR.
- Compare live outcome rates by prompt version after each release.

## Database
- Production: `log_min_duration_statement` around 200 ms per runtime role, with bind parameters off (`log_parameter_max_length = 0`) so the log holds the query's shape, never its values; tag the area (`application_name` or a comment) so a slow query maps to a procedure.
- Development: every API answer carries a `Server-Timing` header with its server time, content statements, wrapper statements (begin, commit, settings) and transactions (`packages/db/src/statement-count.ts`; [database.md](database.md#measuring)). Keep the numbers for speed PRs.
- Record pool waits, connection timeouts and connection errors as metrics or events per role, so pool exhaustion shows up before users report it.
- Production: every API procedure call records one content-free `procedure_timed` event with its path, milliseconds, statements, transactions, `waited_ms` (the longest wait for a transaction to start) and `ok` (`recordTiming` in `packages/api/src/orpc.ts`). A request during which the server opened database connections logs one `rpc.connections` line: counts and milliseconds only ([speed.md](speed.md#connections-at-startup)). It is the truth for speed work; local timings are not ([speed.md](speed.md#measure)).

## App
- Page views, page load speed (web vitals as numbers: `page_lcp`, `page_inp`, `page_cls`, from the host's script) and every save are events.

## Health
- An hourly heartbeat makes one cheap authenticated call to each dependency (database, model gateway, email, chat platform, payments) and records the outcome as an event: ok, down, refused key, low credit, expiring.
- Where something runs every minute (a bot, a worker), it also notices a dependency down for two minutes and a second instance running, and records both.

## Delivery is verified
- A test drives each declared event's trigger and asserts the event was captured (a fake capture client in tests).
- A daily check lists key events with zero volume in the last day that normally have some, and alerts.

## Volume caps
The receiver keeps a fixed number of an app's events and takes 20 requests a second, so one flood can push out everything else. Each server keeps two budgets in memory (per process; shared counting would put a database write on every event):
- Product events (`packages/analytics/src/event-budget.ts`): per event name, the first 500 an hour go whole, then 1 in 100; after 5,000 sent of one event in a UTC day, 1 in 1,000.
- Server exceptions (`packages/analytics/src/exception-budget.ts`): per error group, the first 5 an hour go whole, then 1 in 100 (counted, so the weight is exact); after 300 sent in a day each group sends its first and then 1 in 1,000; after 600, even groups that change every time are sampled. A new group always shows at once.
- Webhooks (`packages/api/src/http/webhook-received.ts`): every delivery is a `webhook_received` event, but ignored types and refused signatures are kept 1 in 100.
- In the code `sample_rate` is how many a kept event stands for; what is sent is the share kept, as OpenTelemetry has it (0.01 for one of a hundred). `sc event summary` already counts with it. Test sinks skip the event budget unless a test passes `{ budget: true }`.

## Alerts and dashboards
- Declare alerts, insights and dashboards in a script in the repo, applied with a scoped API key and matched by name, so a rerun updates and never duplicates; never build them by hand. A test fails when a monitor reads an event the catalog doesn't declare.
- Alerts reach the owner by email or DM for: a new error group, an error-rate spike, failed jobs or workflow steps, a dependency that's down, a refused key, low credit or a key close to expiring, a duplicate instance, a quiet heartbeat, zero-volume key events, and AI or infrastructure cost spikes.
- Four dashboards: Health (errors, failures, dependency checks), Agent quality (turn and tool outcomes, finish reasons, prompt versions, ratings, eval grades), Activity (page views, page speed, domain events, webhooks) and Cost (model and infrastructure spend).
- Exclude internal and test accounts from product dashboards by default.

## Logs
- Structured JSON, one object per line, with `request_id`, `trace_id`, `service`, `area` and `level`.
- Make recent logs readable to Claude through an MCP connector (the host's runtime-logs connector or the analytics tool's logs), with the same redaction.
- Never log secrets, tokens, headers that carry them, or user content. Redact in the logger, not at each call site.

## Next.js setup
- `instrumentation.ts` `register()` sets up error tracking and tracing for the server with `await import()`, so the SDKs don't load on every cold start before they're needed; `onRequestError` reports server render and route errors.
- The browser's events start once, in the root layout, after the page can be used.
