import type { Instrumentation } from 'next';

export async function register() {
  // Published domain events are delivered to the event workflow
  // (docs/agents/events.md). Node only: workflows do not start from the edge.
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { wireWorkflows } = await import('@seawatts/api/workflows/wire');
  await wireWorkflows();
  // A server of our own runs the queue itself; without WORKFLOW_POSTGRES_URL this does nothing.
  const { startPostgresWorld } = await import(
    '@seawatts/api/workflows/postgres-world'
  );
  await startPostgresWorld();
}

// Every request that throws reports once, grouped by its route
// (docs/agents/observability.md). The route pattern, never the URL, so no
// user data reaches the report.
export const onRequestError: Instrumentation.onRequestError = async (
  err,
  _request,
  context,
) => {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { reportServerError } = await import('@seawatts/analytics/errors');
  const route = context.routePath
    .replace(/[^\w.:-]+/g, '.')
    .replace(/^\.|\.$/g, '');
  await reportServerError(err, {
    area: `${context.routeType}.${route || 'root'}`.slice(0, 64),
    code: 'REQUEST_FAILED',
  });
};
