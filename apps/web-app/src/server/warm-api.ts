import { unlazy } from '@orpc/server';
import { sameSecret } from '@seawatts/api/http/cron-schedules';
import { fillPools } from '@seawatts/api/http/open-connections';
import { rpcRouter } from '@seawatts/api/rpc-router';

/**
 * /api/cron/warm: a server that has sat idle starts cold, and its first
 * answer pays for loading the code and opening its database connections. The
 * ping keeps one instance alive with every area's code loaded and each
 * role's connections open, so the next person's first screen answers warm.
 * Pages and the API are one function, so the cron reaches the right one.
 * Vercel Cron sends `Authorization: Bearer $CRON_SECRET`; add the path to
 * vercel.json to turn it on (every-minute schedules need a paid plan).
 */
export async function warmApi(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (
    !secret ||
    !sameSecret(request.headers.get('authorization') ?? '', `Bearer ${secret}`)
  )
    return new Response('Unauthorized', { status: 401 });
  const started = performance.now();
  // Each role's connections: the ping refreshes their idle timer. Outside
  // any transaction and one query per connection, so nothing is pipelined.
  const connections = Promise.all(fillPools());
  // Every area's code, one area at a time with a turn of the event loop
  // between them. On a fresh server loading every area is seconds of module
  // evaluation; loading them all at once holds the event loop for all of it,
  // so a person's first reads that reach this server meanwhile wait behind
  // the whole router (docs/agents/speed.md).
  for (const area of Object.values(rpcRouter)) {
    await unlazy(area);
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  await connections;
  return Response.json(
    { ms: Math.round(performance.now() - started) },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
