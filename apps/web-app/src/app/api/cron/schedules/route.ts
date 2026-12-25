import { timingSafeEqual } from 'node:crypto';

// The schedule reconciliation (docs/agents/events.md): starts a schedule's
// chain that no host started and restarts one whose workflow run was lost.
// Vercel Cron calls it with `Authorization: Bearer $CRON_SECRET`, once a day
// on the free plan (apps/web-app/vercel.json); hourly on a paid one.
// node:crypto: Bun has no constant-time string compare of its own.

const sameSecret = (given: string, expected: string) => {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
};

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (
    !secret ||
    !sameSecret(request.headers.get('authorization') ?? '', `Bearer ${secret}`)
  )
    return new Response('Unauthorized', { status: 401 });
  const { reconcileSchedules } = await import('@seawatts/api/schedules/run');
  const summary = await reconcileSchedules();
  console.info(JSON.stringify({ event: 'cron.schedules', ...summary }));
  return Response.json(summary);
}
