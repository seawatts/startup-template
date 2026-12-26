# The API server

`apps/server` runs the whole API as one long-running Bun process: the signed-in app's API (`/api/rpc`), the public REST API and OpenAPI (`/api/v1`), MCP (`/api/mcp`) and its OAuth endpoints (`/api/oauth/*`, `/.well-known/oauth-*`), sign-in (`/api/auth`), short links, the Stripe webhook, and the workflows behind events and schedules. It is for a machine of our own (seacloud, a container, a VM) with Postgres beside it. The web app's own route files answer the same paths, and that is what seacloud runs by default; use this server when the API should run apart from the pages.

## One set of handlers, two entries

Every API path is a framework-free handler in `packages/api/src/http/` (`(Request) => Response`). The web app's route files and the server's `src/app.ts` both call them, so both answer alike and a fix lands on both.

- New API path: write its handler there, then a thin route file in `apps/web-app/src/app/api/` and a line in `apps/server/src/app.ts`. `apps/server/test/app.test.ts` checks the routing.
- Work after the answer takes a `later` function: Next's `after` in the web app, a tracker in the server (`src/later.ts`) that reports failures and is awaited before the process stops. Never a bare promise.
- Handlers stay free of `Bun.*` and Next imports, so either can load them. `src/main.ts` is the one file that uses `Bun.serve`.
- Heavy areas (sign-in, Stripe) load with `await import()` on first use, as in the routes.

## Workflows

Workflows live in `packages/api/src/workflows` ([events.md](events.md)); both call `wireWorkflows()` at start.

- `bun run build` in `apps/server` runs `workflow build`, which follows the server's imports to those files and writes `.well-known/workflow/v1/flow.mjs`. The server refuses to start without it.
- `src/workflow-transform.ts` (preloaded by `bunfig.toml`) compiles code that starts workflows in step mode as it loads, so `start()` gets the same workflow ids the bundle has.
- The queue runs in the server's process and hands deliveries straight to the flow handler (`registerHandler`), with no HTTP hop.
- Development keeps runs under `.workflow-data`. A hosted server sets `WORKFLOW_POSTGRES_URL`; at start it makes the tables there and takes work from the queue (`packages/api/src/workflows/postgres-world.ts`). The flow route has no authentication of its own in that mode: don't expose `/.well-known/workflow/` past the server's own network.
- The schedule reconciliation that seacloud calls on the web app runs hourly on a timer in `main.ts`.

## Running it

- `bun run --cwd apps/server dev` builds the workflows and serves on `API_PORT` (3001), with the environment of `.env.database.local`.
- Pages in front of it: set `API_URL=http://localhost:3001` for the web app and `APP_URL` (the web app's address) for the server. Next then rewrites every `/api/*` path and short link to the server, so the browser still talks to one address and its cookie and Origin checks hold. Next reads `API_URL` when it builds (rewrites are fixed in the build), so set it for `next build`, not only at start. Without it the web app answers its own API.
- `apps/server/Dockerfile` builds an image from the repository root; the host passes the environment at start, never in the image. It answers `GET /api/health`, and SIGTERM finishes in-flight work before it exits.
- Tests: `bun test` in `apps/server` (routing, and a workflow run that goes through the server's flow route).

## Not included yet

Running the web app's pages without Next (see the TanStack Start comparison), and per-host dashboards. The whole web app on seacloud, pages and API in one: [hosting.md](hosting.md).
