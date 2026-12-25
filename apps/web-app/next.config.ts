import baseConfig from '@seawatts/next-config/base';
import { withWorkflow } from 'workflow/next';

// Compiles the `'use workflow'` and `'use step'` functions in src/workflows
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
  },
  // Short links are shared as /s/<code>; the route handler lives under /api.
  rewrites: async () => [{ destination: '/api/s/:code', source: '/s/:code' }],
});
