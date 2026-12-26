import { afterAll, describe, expect, test } from 'bun:test';

// An app with no Stripe key: organizations are made, everything is open and
// the billing procedures say payments are off. Real database:
// TEST_POSTGRES_URL (bun db:local).
const url = process.env.TEST_POSTGRES_URL;

describe.skipIf(!url)('payments off', () => {
  if (url) process.env.POSTGRES_URL = url;
  process.env.CI ??= 'true';
  delete process.env.STRIPE_SECRET_KEY;
  const loaded = Promise.all([
    import('@seawatts/db/auth-client').then(({ authDb }) => authDb),
    import('@seawatts/db/schema/organizations'),
    import('@seawatts/db/schema/users'),
    import('../src/caller'),
  ]);
  const suffix = Date.now().toString(36);
  const me = {
    email: `payments-${suffix}@example.com`,
    id: `user_payments_${suffix}`,
    name: 'Me',
  };
  const names = [`payments-a-${suffix}`, `payments-b-${suffix}`];
  const seeded = loaded.then(([db, , { Users }]) =>
    db.insert(Users).values(me),
  );
  afterAll(async () => {
    const [db, { Orgs }, { Users }] = await loaded;
    const { eq, inArray } = await import('drizzle-orm');
    await db.delete(Orgs).where(inArray(Orgs.name, names));
    await db.delete(Users).where(eq(Users.id, me.id));
  });

  const as = async (orgId: string | null, userId: string | null = me.id) => {
    const [db, , , { createCaller }] = await loaded;
    return createCaller({
      apiKey: null,
      auth: { orgId, userId },
      authDb: db,
      headers: new Headers(),
      organizationId: orgId,
      session: null,
      user: null,
    } as never);
  };

  test('a person makes an organization, with its key and no customer', async () => {
    await seeded;
    const made = await (await as(null)).org.upsert({ name: names[0] ?? '' });
    expect(made.org.name).toBe(names[0] ?? '');
    expect(made.org.stripeCustomerId).toBe('');
    expect(made.apiKey.key).toBeTruthy();

    const { upsertOrg } = await import('../src/services/upsert-org');
    const second = await upsertOrg({
      name: names[1] ?? '',
      orgId: `org_payments_${suffix}`,
      userId: me.id,
    });
    expect(second.org.stripeCustomerId).toBe('');
    expect(second.apiKey.key).toBeTruthy();
  });

  test('everything is open, signed in or not', async () => {
    for (const api of [await as('org_any'), await as(null, null)]) {
      const access = await api.billing.access();
      expect(access.payments).toBe(false);
      expect(access.entitlements.unlimited_developers).toBe(true);
      expect(Object.values(access.entitlements)).not.toContain(false);
    }
  });

  test('the billing procedures say payments are off', async () => {
    const api = await as('org_any');
    for (const call of [
      () => api.billing.getInvoices({ limit: 1 }),
      () => api.billing.getSubscriptionStatus(),
      () =>
        api.billing.createCheckoutSession({
          cancelUrl: 'https://example.com/no',
          successUrl: 'https://example.com/yes',
        }),
    ])
      await expect(call()).rejects.toMatchObject({
        code: 'NOT_FOUND',
        message: 'Payments are off in this app.',
      });
  });
});
