# The API server

`apps/server` runs the whole API as one long-running Bun process: the signed-in app's API (`/api/rpc`), the public REST API and OpenAPI (`/api/v1`), MCP (`/api/mcp`) and its OAuth endpoints (`/api/oauth/*`, `/.well-known/oauth-*`), sign-in (`/api/auth`), short links, the Stripe webhook, and the workflows behind events and schedules. It is for a machine of our own (seacloud, a container, a VM) with Postgres beside it. Vercel stays the other host: the web app answers the same paths there with the same code.

## One set of handlers, two hosts

Every API path is a framework-free handler in `packages/api/src/http/` (`(Request) => Response`). `src/app.ts` maps the addresses to them, and the web app serves that same map, so the two hosts answer alike and a fix lands on both.

- New API path: write its handler there and a line in `apps/server/src/app.ts`. The web app serves that same app (`apps/web-app/src/server/api.ts`), so it needs nothing more unless the path is outside `/api` and `/s`; then add it to `apiRoutes` in `apps/web-app/vite.config.ts`. `apps/server/test/app.test.ts` checks the routing.
- Work after the answer takes a `later` function: the host's `waitUntil` in the web app, a tracker in the server (`src/later.ts`) that reports failures and is awaited before the process stops. Never a bare promise.
- Handlers stay free of `Bun.*`, so either host can load them. `src/main.ts` is the one file that uses `Bun.serve`.
- Heavy areas (sign-in, Stripe) load with `await import()` on first use, as in the routes.

## Workflows

Workflows live in `packages/api/src/workflows` ([events.md](events.md)); both hosts call `wireWorkflows()` at start.

- `bun run build` in `apps/server` runs `workflow build`, which follows the server's imports to those files and writes `.well-known/workflow/v1/flow.mjs`. The server refuses to start without it.
- `src/workflow-transform.ts` (preloaded by `bunfig.toml`) compiles code that starts workflows in step mode as it loads, so `start()` gets the same workflow ids the bundle has.
- The queue runs in the server's process and hands deliveries straight to the flow handler (`registerHandler`), with no HTTP hop.
- Development keeps runs under `.workflow-data`. A hosted server sets `WORKFLOW_TARGET_WORLD=@workflow/world-postgres` and `WORKFLOW_POSTGRES_URL`, and runs `bunx --package=@workflow/world-postgres bootstrap` once per database (it is idempotent). The flow route has no authentication of its own in that mode: don't expose `/.well-known/workflow/` past the server's own network.
- The schedule reconciliation that Vercel Cron runs for the web app runs hourly on a timer in `main.ts`.

## Running it

- `bun run --cwd apps/server dev` builds the workflows and serves on `API_PORT` (3001), with the usual environment from Infisical (`bun with-env`).
- Pages in front of it: build the web app with `API_URL=http://localhost:3001` and give the server `APP_URL` (the web app's address). The web app then passes every API path and short link on to the server, so the browser still talks to one address and its cookie and Origin checks hold. `API_URL` is fixed in the build, so set it for `bun run build`, not only at start. Without it the web app answers its own API, as on Vercel.
- `apps/server/Dockerfile` builds an image from the repository root; the host passes the environment at start, never in the image. It answers `GET /api/health`, and SIGTERM finishes in-flight work before it exits.
- Tests: `bun test` in `apps/server` (routing, and a workflow run that goes through the server's flow route).

## Not included yet

A deploy target for seacloud, and per-host dashboards.
