import { reportServerError } from '@seawatts/analytics/errors';
import { productName } from '@seawatts/api/http/product';
import { createApp } from '@seawatts/server/app';
import { defineHandler } from 'nitro';

// Every /api path, short link and OAuth document, answered in this process
// by the same function the standalone API server runs (apps/server). With
// API_URL set these addresses go to that server instead (vite.config.ts).
export default defineHandler(async (event) => {
  // The keep-warm ping, for Vercel Cron (docs/agents/api.md).
  if (event.url.pathname === '/api/cron/warm') {
    const { warmApi } = await import('./warm-api');
    return warmApi(event.req);
  }
  return createApp({
    later: (task) => {
      event.req.waitUntil?.(
        task().catch((error: unknown) =>
          reportServerError(error, {
            area: 'request.later',
            code: 'LATER_FAILED',
          }),
        ),
      );
    },
    productName,
  })(event.req);
});
