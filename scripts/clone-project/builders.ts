// The database `bun db:local` prepares on this machine.
const LOCAL_POSTGRES_URL =
  'postgresql://postgres:postgres@127.0.0.1:14322/postgres';

/** A database address or password, which belongs to one app and is never copied. */
export function isDatabaseSecret(key: string): boolean {
  return /^(POSTGRES|DATABASE|SUPABASE)_|^NEXT_PUBLIC_SUPABASE_/.test(key);
}

/** The new app's own values, the same in every environment. */
export function buildProjectSecrets(
  betterAuthSecret: string,
  posthogApiKey: string,
  posthogHost: string,
): Record<string, string> {
  return {
    BETTER_AUTH_SECRET: betterAuthSecret,
    NEXT_PUBLIC_POSTHOG_HOST: posthogHost,
    NEXT_PUBLIC_POSTHOG_KEY: posthogApiKey,
    POSTHOG_HOST: posthogHost,
    POSTHOG_KEY: posthogApiKey,
  };
}

export function buildLocalDevOverrides(): Record<string, string> {
  return { POSTGRES_URL: LOCAL_POSTGRES_URL };
}
