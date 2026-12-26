// The API as a standalone Bun server: the signed-in app's API, the public
// REST API, MCP, sign-in, webhooks and the workflows behind events and
// schedules, on one long-running process (docs/agents/server.md). The web
// app's own route files answer the same way on Vercel.
//
//   bun run --cwd apps/server dev     builds the workflows, then serves
//   bun run --cwd apps/server start   serves a build
import { reportServerError } from '@seawatts/analytics/errors';
import { reconcileSchedulesNow } from '@seawatts/api/http/cron-schedules';
import { openPools } from '@seawatts/api/http/open-connections';
import { productName } from '@seawatts/api/http/product';
import { preparePostgresWorld } from '@seawatts/api/workflows/postgres-world';
import { wireWorkflows } from '@seawatts/api/workflows/wire';
import { createApp } from './app';
import { afterAnswers } from './later';
import { loadWorkflowRoutes } from './workflow-routes';

// API_PORT, not PORT: a shell that sets PORT for the web app runs both.
const port = Number(process.env.API_PORT ?? 3001);
// Hosted: a server whose database is a network hop away (docs/agents/speed.md).
const hosted = process.env.NODE_ENV === 'production';

const workflow = await loadWorkflowRoutes();
await wireWorkflows();
// The workflow backend: on this machine in development (`.workflow-data`),
// Postgres beside the app when WORKFLOW_POSTGRES_URL is set. Started once,
// before the first request.
await preparePostgresWorld();
const { getWorld } = await import('workflow/runtime');
const world = await getWorld();
// Both of those run the queue in this process, so its deliveries go
// straight to the flow handler, with no HTTP hop back to this server.
world.registerHandler?.('__wkf_workflow_', async (request) =>
  workflow.flow(request),
);
await world.start?.();

// A fresh server opens its database connections now, while nobody waits.
if (hosted) openPools('server');

const { later, settled } = afterAnswers();
const app = createApp({ later, productName, workflow });

const server = Bun.serve({
  async fetch(request) {
    try {
      return await app(request);
    } catch (error) {
      // The route, never the URL, so no user data reaches the report.
      await reportServerError(error, {
        area: `server.${new URL(request.url).pathname.split('/')[2] ?? 'root'}`.slice(
          0,
          64,
        ),
        code: 'REQUEST_FAILED',
        service: 'server',
      });
      return new Response('Internal error', { status: 500 });
    }
  },
  hostname: process.env.HOST ?? '0.0.0.0',
  // Long enough for a model's answer streamed over MCP.
  idleTimeout: 120,
  port,
});
console.info(JSON.stringify({ event: 'server.listening', port: server.port }));

// The schedule reconciliation, which Vercel Cron runs for the web app: a
// chain no host started, or whose run was lost, starts again. Hourly here,
// since it costs one query when nothing is wrong.
const reconcile = () =>
  reconcileSchedulesNow().catch((error: unknown) =>
    reportServerError(error, {
      area: 'cron.schedules',
      code: 'RECONCILE_FAILED',
      service: 'server',
    }),
  );
const reconciling = setInterval(reconcile, 60 * 60 * 1000);

// A deploy stops the old server: finish what is in flight, then go.
const stop = async () => {
  clearInterval(reconciling);
  await server.stop();
  await settled();
  process.exit(0);
};
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
