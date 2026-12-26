import { expect, test } from 'bun:test';
import { isDatabaseSecret } from '../clone-project/builders';

test("a new app never gets another app's database", () => {
  for (const key of [
    'POSTGRES_URL',
    'POSTGRES_AUTH_URL',
    'POSTGRES_PASSWORD',
    'DATABASE_URL',
    'DATABASE_ADMIN_URL',
    'SUPABASE_SERVICE_ROLE_KEY',
    'NEXT_PUBLIC_SUPABASE_URL',
  ])
    expect(isDatabaseSecret(key)).toBe(true);
  for (const key of ['BETTER_AUTH_SECRET', 'RESEND_API_KEY', 'VERCEL_TOKEN'])
    expect(isDatabaseSecret(key)).toBe(false);
});
