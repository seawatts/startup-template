/**
 * Preloaded by the root `bun test` (see /bunfig.toml).
 *
 * The unit suite must pass from a clean checkout with no service
 * credentials, and must never reach a real database, a paid model or any
 * other hosted service. So this file:
 *
 * - removes model-provider keys, so a missed stub fails fast instead of
 *   making a paid call;
 * - sets every variable the env schemas validate at import time to a
 *   placeholder that cannot reach anything (`.invalid` hosts never
 *   resolve), replacing any real value that was loaded into the shell.
 *
 * Tests that need a real database read TEST_POSTGRES_URL and skip without
 * it; under the checks this file makes that database (the end of the file).
 */

const MODEL_PROVIDER_KEYS = [
  'ANTHROPIC_API_KEY',
  'GEMINI_API_KEY',
  'GOOGLE_API_KEY',
  'GOOGLE_GENERATIVE_AI_API_KEY',
  'OPENAI_API_KEY',
  'OPENROUTER_API_KEY',
];

for (const key of MODEL_PROVIDER_KEYS) {
  delete process.env[key];
}

const PLACEHOLDER_ENV: Record<string, string> = {
  BETTER_AUTH_SECRET: 'unit-test-placeholder-secret-0000000000',
  BETTER_AUTH_URL: 'http://unit-test.invalid',
  GOOGLE_CLIENT_ID: 'unit-placeholder',
  GOOGLE_CLIENT_SECRET: 'unit-placeholder',
  NEXT_PUBLIC_APP_ENV: 'development',
  NEXT_PUBLIC_POSTHOG_HOST: 'http://posthog.unit-test.invalid',
  NEXT_PUBLIC_POSTHOG_KEY: 'phc_unit-placeholder',
  NEXT_PUBLIC_SUPABASE_ANON_KEY: 'unit-placeholder',
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_unit-placeholder',
  NEXT_PUBLIC_SUPABASE_URL: 'http://supabase.unit-test.invalid',
  POSTGRES_URL: 'postgresql://unit:unit@postgres.unit-test.invalid:5432/unit',
  POSTHOG_HOST: 'http://posthog.unit-test.invalid',
  POSTHOG_KEY: 'phc_unit-placeholder',
  RESEND_API_KEY: 're_unit-placeholder',
  STRIPE_PUBLISHABLE_KEY: 'pk_test_unit-placeholder',
  STRIPE_SECRET_KEY: 'sk_test_unit-placeholder',
  STRIPE_WEBHOOK_SECRET: 'whsec_unit-placeholder',
};

for (const [key, value] of Object.entries(PLACEHOLDER_ENV)) {
  process.env[key] = value;
}

// `bun test --parallel` runs several test processes, and each gets a Postgres
// of its own (scripts/checks/test-postgres.ts).
const servers = process.env.TEST_POSTGRES_ADMIN_URLS?.split(',') ?? [];
const worker = Number(process.env.BUN_TEST_WORKER_ID ?? 0);
if (servers.length > 0) {
  const own = servers[worker > 0 ? worker - 1 : 0];
  if (!own)
    throw new Error(
      `Test process ${worker} has no Postgres: only ${servers.length} are up.`,
    );
  process.env.TEST_POSTGRES_ADMIN_URL = own;
}

// Test files that need a migrated database read TEST_POSTGRES_URL. On the
// checks' throwaway servers, make one, reached as the real roles.
const adminUrl = process.env.TEST_POSTGRES_ADMIN_URL;
if (adminUrl && !process.env.TEST_POSTGRES_URL) {
  const { prepareTestDatabase } = await import('@seawatts/db/test-database');
  const { urlVariable } = await import('@seawatts/db/roles');
  const urls = await prepareTestDatabase(adminUrl);
  process.env.TEST_POSTGRES_URL = urls.web;
  for (const job of ['auth', 'worker', 'migrator'] as const)
    process.env[urlVariable[job]] = urls[job];
}
