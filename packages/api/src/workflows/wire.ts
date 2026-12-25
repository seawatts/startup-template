// Connects published events and schedules to durable workflows. Each host
// that runs the API calls it once at start: the web app from
// src/server/start.ts, the API server from its main.ts. Nothing here runs
// until an event or a schedule needs it, so a host's first answer loads
// none of the workflow runtime.
export async function wireWorkflows() {
  const [{ deliverEventsWith }, { wireSchedules }] = await Promise.all([
    import('../events/publish'),
    import('../schedules/start'),
  ]);
  deliverEventsWith(async (event) => {
    const { deliverEvent } = await import('./deliver');
    await deliverEvent(event);
  });
  // A schedule's chain is a durable workflow run (docs/agents/events.md).
  wireSchedules(async (organizationId, kind, subjectId, token) => {
    const [{ start }, { scheduleWorkflow }] = await Promise.all([
      import('workflow/api'),
      import('./schedules'),
    ]);
    await start(scheduleWorkflow, [organizationId, kind, subjectId, token]);
  });
}
