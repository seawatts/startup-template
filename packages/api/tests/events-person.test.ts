import { afterEach, expect, test } from 'bun:test';
import { createHmac } from 'node:crypto';

process.env.POSTGRES_URL ??= 'postgres://localhost:5432/unused';
process.env.CI ??= 'true';

afterEach(() => {
  delete process.env.EVENTS_KEY;
});

async function ask(userId: string | null) {
  const [{ createRouterClient }, { authRouter }] = await Promise.all([
    import('@orpc/server'),
    import('../src/router/auth'),
  ]);
  return createRouterClient(
    { eventsPerson: authRouter.eventsPerson },
    { context: { apiKey: null, auth: { orgId: null, userId } } as never },
  ).eventsPerson();
}

test('a page gets its person signed with the key the host gave the app', async () => {
  process.env.EVENTS_KEY = 'a key';
  expect(await ask('user_1')).toEqual({
    collected: true,
    person: `user_1.${createHmac('sha256', 'a key').update('user_1').digest('hex')}`,
  });
  expect(await ask(null)).toEqual({ collected: true, person: null });
});

test('a host that collects nothing is said to', async () => {
  expect(await ask('user_1')).toEqual({ collected: false, person: null });
});
