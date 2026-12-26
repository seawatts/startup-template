# Hosting on seacloud

The web app runs whole on seacloud: pages, API, workflows and crons in one container with Postgres beside it. It is built from the commit with no Dockerfile, no settings and no database, and started with only what seacloud gives every app.

## A build has no settings

- `next build` loads every route to look at it. The env modules (`packages/db/src/env.ts`, `packages/auth/src/env.ts`) hand out stand-ins while `building()` (`@seawatts/utils/hosting`), and only then: a server without a needed setting still refuses to work.
- A new required setting needs such a stand-in, or is read where it is used. Prove it: `env -i HOME=$HOME PATH=$PATH bun run build --filter @seawatts/web-app`.
- Turborepo does not cache the web app's build (`turbo.json`): a cached one leaves nothing to start. Next.js keeps its own cache.
- `NEXT_PUBLIC_*` values are written into the browser's code at build time, so a host that builds without settings can't give them. The browser knows its own address (`useAppUrl`); the server reads its settings when it starts.
- Marketing pages are made at build time. Their address for link previews is a constant to change once per app: `apps/web-app/src/app/(marketing)/_lib/site-url.ts`.

## What a server needs

| Setting | Without it |
| --- | --- |
| `POSTGRES_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, and `LOGIN_*` or `GOOGLE_*` | Seacloud sets them. `/api/health` answers 503 without the database, the secret or a way to sign in |
| `POSTGRES_AUTH_URL`, `POSTGRES_WORKER_URL`, `DATABASE_CA_CERT`, `CRON_SECRET`, `WORKFLOW_POSTGRES_URL` | Seacloud sets them |
| `OTEL_EXPORTER_OTLP_LOGS_ENDPOINT`, `EVENTS_KEY` | Seacloud sets them. Nothing is sent from servers or pages; errors are still logged |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Payments are off (`paymentsOn()` in `@seawatts/stripe/payments`): every feature is open, nothing about plans shows, the billing procedures answer 404 |
| `RESEND_API_KEY` and `EMAIL_FROM` | Email is off (`emailOn()` in `@seawatts/email/email-on`): an invitation shows a link to copy |
| `OPENROUTER_API_KEY` | A model call fails |

Payments and email turn on when the owner saves their keys and the app restarts; there is no other switch. Code that needs one asks the function above, and the screen works without it. In a component, ask `usePaymentsOn()`.

`/api/health` (`packages/api/src/http/health.ts`) asks each database role one query and names the part that failed, so a deploy that can't work stops there and the old version stays.

## Good to know

- Events and errors go to seacloud, from servers and pages ([observability.md](observability.md#where-it-goes)). Elsewhere errors are in the server's log and the rest is dropped.
- `inProduction()` and `release()` in `@seawatts/utils/hosting` read `SEACLOUD_COMMIT`. Don't read it elsewhere.
- Crons are the `crons` in `apps/web-app/vercel.json`, the file format seacloud reads. Its `git.deploymentEnabled: false` only keeps an old Vercel project connected to the repository from building.
- A request's own URL names the inside address (`http://0.0.0.0:3000`). For the public one use `publicOrigins()`.
- Workflows run in Postgres (`packages/api/src/workflows/postgres-world.ts`): at start the server makes the tables and begins taking work. It opens 5 connections and does 5 jobs at a time, because two versions overlap during a deploy and the login has 20; `WORKFLOW_POSTGRES_MAX_POOL_SIZE` and `WORKFLOW_POSTGRES_WORKER_CONCURRENCY` change that.
- The backend is loaded by name, so file tracing can't see it: `next.config.ts` names its files with `tracedPackage`.
