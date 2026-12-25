import { handleRpc } from '@seawatts/api/http/rpc';
import { isWarmPing, openConnectionsAtStart, warmApi } from '~/server/warm-api';

// A fresh server opens its database connections now, while nobody waits
// (hosted only; docs/agents/speed.md).
openConnectionsAtStart();

// The signed-in app's API (packages/api http/rpc.ts). The warm ping is the
// Vercel host's own: it keeps this function's instances started.
async function handler(request: Request) {
  if (isWarmPing(request)) return warmApi(request);
  return handleRpc(request);
}

export { handler as GET, handler as POST };
