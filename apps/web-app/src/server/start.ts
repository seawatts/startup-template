import { openPools } from '@seawatts/api/http/open-connections';
import { wireWorkflows } from '@seawatts/api/workflows/wire';
import { definePlugin } from 'nitro';
import { reportRequestError } from './report-error';

// Runs once when a server starts, before its first request.
export default definePlugin((nitro) => {
  // Every request that throws reports once (docs/agents/observability.md).
  nitro.hooks.hook('error', (error, context) => {
    const address = context.event?.req.url;
    void reportRequestError(error, address && new URL(address).pathname);
  });

  // The build runs this server too, to write the public pages.
  if (process.env.TSS_PRERENDERING === 'true') return;

  // Published domain events and schedules start workflows
  // (docs/agents/events.md).
  void wireWorkflows();

  // A hosted server opens its database connections now, while nobody waits
  // (docs/agents/speed.md). Not locally: each is a Postgres backend.
  if (process.env.VERCEL === '1' && !process.env.API_URL) openPools('web');
});
