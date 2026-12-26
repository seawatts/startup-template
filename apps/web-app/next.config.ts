import baseConfig from '@seawatts/next-config/base';
import { withWorkflow } from 'workflow/next';
import { tracedPackage } from './traced-package';

// Compiles the `'use workflow'` and `'use step'` functions this app reaches
// (packages/api src/workflows, through instrumentation.ts)
// and serves the routes the workflow queue calls (docs/agents/events.md).
export default withWorkflow({
  ...baseConfig,
  // Workflow reaches @vercel/oidc, which loads jose 5. Bun resolves jose to
  // its `bun` export (the browser build) and file tracing follows Node's, so
  // ship that build too (docs/agents/bun.md; `check:trace` fails without it).
  outputFileTracingIncludes: {
    ...(baseConfig.outputFileTracingIncludes ?? {}),
    '/**': [
      '../../node_modules/@vercel/oidc/node_modules/jose/dist/browser/**/*',
    ],
    // The workflow backend of a server of our own, loaded by name
    // (@seawatts/api/workflows/postgres-world). There all routes are one
    // server, so naming it for one is enough; Vercel has its own queue.
    ...(process.env.VERCEL
      ? {}
      : {
          '/api/health': tracedPackage(
            '@workflow/world-postgres',
            import.meta.dirname,
          ),
        }),
  },
  // With API_URL set, the API server (apps/server) answers every /api path
  // and short link, and this app serves only pages; the browser still talks
  // to one address, so cookies and the Origin check work as before. Without
  // it, this app's own route files answer (docs/agents/server.md).
  rewrites: async () => {
    const api = process.env.API_URL?.replace(/\/$/, '');
    if (api)
      return {
        afterFiles: [],
        beforeFiles: [
          { destination: `${api}/api/:path*`, source: '/api/:path*' },
          { destination: `${api}/s/:code`, source: '/s/:code' },
          {
            destination: `${api}/.well-known/:path(oauth-.*)`,
            source: '/.well-known/:path(oauth-.*)',
          },
        ],
        fallback: [],
      };
    // Short links are shared as /s/<code>; the route handler lives under /api.
    return [{ destination: '/api/s/:code', source: '/s/:code' }];
  },
});
