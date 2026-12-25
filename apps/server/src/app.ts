import type { Later } from '@seawatts/api/http/later';
import { handleRpc, rpcPrefix } from '@seawatts/api/http/rpc';

// The public API and MCP call procedures through the whole router, Stripe
// included; the signed-in app's API loads each area on first use. So only
// /api/rpc loads up front (packages/api tests/cold-start-graph.test.ts).
const publicApiPrefix = '/api/v1';

type Handler = (request: Request) => Response | Promise<Response>;

export type AppOptions = {
  /** Work after the answer (src/later.ts). */
  later: Later;
  productName: string;
  /**
   * The routes the workflow queue calls, from the bundle `bun run build`
   * makes. Left out where no workflow runs (tests).
   */
  workflow?: { flow: Handler; webhook: Handler };
};

const notFound = () => new Response('Not found', { status: 404 });

/** MCP sign-in for AI apps (packages/api src/http/oauth.ts). */
async function oauth(request: Request, pathname: string, later: Later) {
  const http = await import('@seawatts/api/http/oauth');
  const { oauthPaths: paths } = http;
  if (pathname.startsWith(paths.protectedResource))
    return http.handleProtectedResource(request);
  if (pathname === paths.authorizationServer)
    return http.handleAuthorizationServer(request);
  if (pathname === paths.register) return http.handleRegister(request);
  if (pathname === paths.token) return http.handleToken(request, { later });
  if (pathname === paths.revoke) return http.handleRevoke(request, { later });
  return null;
}

/**
 * The API as one function from request to answer: the same handlers the
 * web app's route files call (packages/api src/http), so the two hosts
 * answer alike. Areas a cold start doesn't need load on first use.
 */
export function createApp({ later, productName, workflow }: AppOptions) {
  return async (request: Request): Promise<Response> => {
    const { pathname } = new URL(request.url);

    if (pathname === '/api/health')
      return Response.json(
        { status: 'healthy', timestamp: new Date().toISOString() },
        { headers: { 'Cache-Control': 'no-store' } },
      );
    if (pathname === rpcPrefix || pathname.startsWith(`${rpcPrefix}/`))
      return handleRpc(request);
    if (
      pathname === publicApiPrefix ||
      pathname.startsWith(`${publicApiPrefix}/`)
    ) {
      const { handlePublicApi } = await import('@seawatts/api/http/public-api');
      return handlePublicApi(request, { later, productName });
    }
    if (pathname === '/api/mcp') {
      const { handleMcp } = await import('@seawatts/api/http/mcp-endpoint');
      return handleMcp(request, { later, productName });
    }
    if (
      pathname.startsWith('/api/oauth/') ||
      pathname.startsWith('/.well-known/oauth-')
    ) {
      const answer = await oauth(request, pathname, later);
      if (answer) return answer;
    }
    if (pathname.startsWith('/api/auth/')) {
      const { auth } = await import('@seawatts/auth/server');
      return auth.handler(request);
    }
    const short = /^\/(?:api\/)?s\/([\w-]{1,64})$/.exec(pathname);
    if (short?.[1] && request.method === 'GET') {
      const { handleShortLink } = await import('@seawatts/api/http/short-link');
      return handleShortLink(short[1]);
    }
    if (pathname === '/api/webhooks/stripe' && request.method === 'POST') {
      const { handleStripeWebhook } = await import(
        '@seawatts/api/http/stripe-webhook'
      );
      return handleStripeWebhook(request);
    }
    if (pathname === '/api/cron/schedules' && request.method === 'GET') {
      const { handleCronSchedules } = await import(
        '@seawatts/api/http/cron-schedules'
      );
      return handleCronSchedules(request);
    }
    if (workflow && pathname === '/.well-known/workflow/v1/flow')
      return request.method === 'POST' ? workflow.flow(request) : notFound();
    if (workflow && pathname.startsWith('/.well-known/workflow/v1/webhook/'))
      return workflow.webhook(request);
    return notFound();
  };
}
