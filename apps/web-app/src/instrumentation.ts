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

export const onRequestError: Instrumentation.onRequestError = async (
  err,
  request,
) => {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { posthog } = await import('@seawatts/analytics/posthog/server');
    let distinctId = null;

    if (request.headers.cookie) {
      const cookieString = request.headers.cookie as string;
      const postHogCookieMatch = cookieString.match(
        /ph_phc_.*?_posthog=([^;]+)/,
      );

      if (postHogCookieMatch?.[1]) {
        try {
          const decodedCookie = decodeURIComponent(postHogCookieMatch[1]);
          const postHogData = JSON.parse(decodedCookie);
          distinctId = postHogData.distinct_id;
        } catch (e) {
          console.error('Error parsing PostHog cookie:', e);
        }
      }
    }

    posthog.captureException(err, distinctId || undefined);
  }
};
