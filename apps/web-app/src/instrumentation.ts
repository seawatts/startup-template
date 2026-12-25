import type { Instrumentation } from 'next';

export async function register() {
  // Published domain events are delivered to the event workflow
  // (docs/agents/events.md). Node only: workflows do not start from the edge.
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const [{ deliverEventsWith }, { deliverEvent }, { wireSchedules }] =
    await Promise.all([
      import('@seawatts/api/events/publish'),
      import('./server/event-delivery'),
      import('@seawatts/api/schedules/start'),
    ]);
  deliverEventsWith(deliverEvent);
  // A schedule's chain is a durable workflow run (docs/agents/events.md).
  wireSchedules(async (organizationId, kind, subjectId, token) => {
    const [{ start }, { scheduleWorkflow }] = await Promise.all([
      import('workflow/api'),
      import('./workflows/schedules'),
    ]);
    await start(scheduleWorkflow, [organizationId, kind, subjectId, token]);
  });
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
