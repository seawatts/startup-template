import { building } from '@seawatts/utils/hosting';
import { createEnv } from '@t3-oss/env-nextjs';
import { vercel } from '@t3-oss/env-nextjs/presets-zod';
import { z } from 'zod';

export const env = createEnv({
  extends: [vercel()],

  runtimeEnv: {
    POSTGRES_AUTH_URL: process.env.POSTGRES_AUTH_URL,
    POSTGRES_MIGRATOR_URL: process.env.POSTGRES_MIGRATOR_URL,
    POSTGRES_URL:
      process.env.POSTGRES_URL ??
      // Never connected to: a pool opens on its first query.
      (building() ? 'postgres://build@build.invalid/none' : undefined),
    POSTGRES_WORKER_URL: process.env.POSTGRES_WORKER_URL,
  },

  // One login role per job (docs/agents/database-roles.md). POSTGRES_URL is
  // the web role. A role's URL that is not set falls back to POSTGRES_URL,
  // which is only right before the one-time bootstrap has made the roles.
  server: {
    POSTGRES_AUTH_URL: z.string().url().optional(),
    POSTGRES_MIGRATOR_URL: z.string().url().optional(),
    POSTGRES_URL: z.string().url(),
    POSTGRES_WORKER_URL: z.string().url().optional(),
  },

  skipValidation:
    !!process.env.CI ||
    process.env.npm_lifecycle_event === 'lint' ||
    process.env.npm_lifecycle_event === 'knip',
});
