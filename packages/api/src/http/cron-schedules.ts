import { timingSafeEqual } from 'node:crypto';

// The schedule reconciliation (docs/agents/events.md): starts a schedule's
// chain that no host started and restarts one whose workflow run was lost.
// Vercel Cron calls it with `Authorization: Bearer $CRON_SECRET`, once a day
// on the free plan (apps/web-app/vercel.json); the API server runs it on a
// timer of its own (apps/server/src/main.ts).
// node:crypto: there is no Web or Bun constant-time compare that also runs
// on Node.

export const sameSecret = (given: string, expected: string) => {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
};

export async function reconcileSchedulesNow() {
  const { reconcileSchedules } = await import('../schedules/run');
  const summary = await reconcileSchedules();
  console.info(JSON.stringify({ event: 'cron.schedules', ...summary }));
  return summary;
}

export async function handleCronSchedules(
  request: Request,
  env = process.env,
): Promise<Response> {
  const secret = env.CRON_SECRET;
  if (
    !secret ||
    !sameSecret(request.headers.get('authorization') ?? '', `Bearer ${secret}`)
  )
    return new Response('Unauthorized', { status: 401 });
  return Response.json(await reconcileSchedulesNow());
}
