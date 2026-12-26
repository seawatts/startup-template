import { building } from '@seawatts/utils/hosting';
import { createEnv } from '@t3-oss/env-nextjs';
import { z } from 'zod';

const given = {
  BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET,
  BETTER_AUTH_URL: process.env.BETTER_AUTH_URL,
  GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET,
  LOGIN_CLIENT_ID: process.env.LOGIN_CLIENT_ID,
  LOGIN_CLIENT_SECRET: process.env.LOGIN_CLIENT_SECRET,
  LOGIN_URL: process.env.LOGIN_URL,
  NODE_ENV: process.env.NODE_ENV,
  VERCEL_ENV: process.env.VERCEL_ENV,
  VERCEL_PROJECT_PRODUCTION_URL: process.env.VERCEL_PROJECT_PRODUCTION_URL,
  VERCEL_URL: process.env.VERCEL_URL,
};

export const env = createEnv({
  /**
   * Specify your client-side environment variables schema here. This way you can ensure the app
   * isn't built with invalid env vars. To expose them to the client, prefix them with
   * `NEXT_PUBLIC_`.
   */
  client: {},

  /**
   * Makes it so that empty strings are treated as undefined. `SOME_VAR: z.string()` and
   * `SOME_VAR=''` will throw an error.
   */
  emptyStringAsUndefined: true,

  runtimeEnv: building()
    ? // Read by nothing but the build's look at each route (hosting.ts).
      {
        ...given,
        BETTER_AUTH_SECRET: 'stand-in-while-building-never-on-a-server',
        GOOGLE_CLIENT_ID: 'building',
        GOOGLE_CLIENT_SECRET: 'building',
      }
    : given,

  /**
   * Specify your server-side environment variables schema here. This way you can ensure the app
   * isn't built with invalid env vars.
   */
  server: {
    BETTER_AUTH_SECRET: z.string().min(32),
    // Optional: Override the base URL for local development
    // Set this to your local IP (e.g., http://192.168.0.19:3000) for Expo Go OAuth
    BETTER_AUTH_URL: z.url().optional(),
    // The app's own registration at Google, or LOGIN_* from seacloud: one of
    // the two is needed (sign-in-source.ts).
    GOOGLE_CLIENT_ID: z.string().optional(),
    GOOGLE_CLIENT_SECRET: z.string().optional(),
    LOGIN_CLIENT_ID: z.string().optional(),
    LOGIN_CLIENT_SECRET: z.string().optional(),
    LOGIN_URL: z.url().optional(),
    NODE_ENV: z
      .enum(['development', 'production', 'test'])
      .default('development'),
    // Vercel environment variables (automatically injected on Vercel)
    VERCEL_ENV: z.enum(['development', 'preview', 'production']).optional(),
    VERCEL_PROJECT_PRODUCTION_URL: z.string().optional(),
    VERCEL_URL: z.string().optional(),
  },
});
