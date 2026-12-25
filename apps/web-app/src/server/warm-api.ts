import { unlazy } from '@orpc/server';
import { sameSecret } from '@seawatts/api/http/cron-schedules';
import {
  fillPools as fill,
  openPools,
} from '@seawatts/api/http/open-connections';
import { rpcRouter } from '@seawatts/api/rpc-router';

/**
 * Opens each role's connections when the server starts, not when its first
 * page asks: a fresh server's first screen otherwise waits for every
 * connection it needs to open, one stage after another (measured with a
 * 250 ms open: docs/agents/speed.md). Hosted servers only: a local
 * connection is a Postgres backend, shared with everything else on the
 * machine. Never during the build, which loads this module too.
 */
export function openConnectionsAtStart(
  env: Record<string, string | undefined> = process.env,
  open: () => Promise<unknown>[] = fill,
) {
  if (env.VERCEL !== '1' || env.NEXT_PHASE === 'phase-production-build')
    return false;
  openPools('web', open);
  return true;
}

// A cron pings /api/rpc/__warm (app/api/cron/warm): a server that has sat
// idle starts cold, and its first answer pays for loading the code and
// opening its database connections. The ping keeps one instance alive with
// every area's code loaded and each role's connections open, so the next
// person's first screen answers warm.
export function isWarmPing(request: Request) {
  return (
    request.method === 'GET' &&
    new URL(request.url).pathname === '/api/rpc/__warm'
  );
}

export async function warmApi(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (
    !secret ||
    !sameSecret(request.headers.get('authorization') ?? '', `Bearer ${secret}`)
  )
    return new Response('Unauthorized', { status: 401 });
  const started = performance.now();
  // Each role's connections (`fill`): the ping refreshes their idle timer.
  // Outside any transaction and one query per connection, so nothing is
  // pipelined.
  const connections = Promise.all(fill());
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
