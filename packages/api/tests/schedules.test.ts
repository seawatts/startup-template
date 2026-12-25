import { afterAll, describe, expect, test } from 'bun:test';
import { takeUndeliveredEvents } from '../src/events/publish';

// Needs a real PostgreSQL with the migrations applied: TEST_POSTGRES_URL.
const url = process.env.TEST_POSTGRES_URL;

describe.skipIf(!url)('schedules, with a database', () => {
  if (url) process.env.POSTGRES_URL = url;
  process.env.CI ??= 'true';
  const loaded = Promise.all([
    import('@seawatts/db/auth-client'),
    import('@seawatts/db/schema/api-keys'),
    import('@seawatts/db/schema/organizations'),
    import('@seawatts/db/schema/users'),
    import('@seawatts/db/schema/schedules'),
    import('@seawatts/db/transaction'),
    import('../src/schedules/run'),
    import('drizzle-orm'),
  ]);
  const suffix = Date.now().toString(36);
  const userId = `user_schedules_${suffix}`;
  const orgId = `org_schedules_${suffix}`;
  const seeded = loaded.then(async ([{ authDb }, , { Orgs }, { Users }]) => {
    await authDb.insert(Users).values({
      email: `${userId}@example.com`,
      id: userId,
      name: 'Schedules Test',
    });
    await authDb.insert(Orgs).values({ id: orgId, name: orgId });
  });
  afterAll(async () => {
    const [{ authDb }, , { Orgs }, { Users }, , , , { eq }] = await loaded;
    await authDb.delete(Orgs).where(eq(Orgs.id, orgId));
    await authDb.delete(Users).where(eq(Users.id, userId));
  });

  type Started = { kind: string; subjectId: string; token: string };
  const recorder = () => {
    const started: Started[] = [];
    const start = async (
      _organizationId: string,
      kind: string,
      subjectId: string,
      token: string,
    ) => {
      started.push({ kind, subjectId, token });
    };
    return { start, started };
  };

  async function newKey(expiresAt: Date | null) {
    await seeded;
    const [, { ApiKeys }, , , , { inTenant }] = await loaded;
    const [key] = await inTenant(orgId, (tx) =>
      tx
        .insert(ApiKeys)
        .values({ expiresAt, name: 'scheduled', organizationId: orgId, userId })
        .returning(),
    );
    if (!key) throw new Error('no key');
    return key;
  }

  async function setExpiry(keyId: string, expiresAt: Date | null) {
    const [, { ApiKeys }, , , , { inTenant }, , { eq }] = await loaded;
    await inTenant(orgId, (tx) =>
      tx.update(ApiKeys).set({ expiresAt }).where(eq(ApiKeys.id, keyId)),
    );
  }

  async function scheduleOf(keyId: string) {
    const [, , , , { Schedules }, { inTenant }, , { and, eq }] = await loaded;
    const [row] = await inTenant(orgId, (tx) =>
      tx
        .select()
        .from(Schedules)
        .where(
          and(
            eq(Schedules.kind, 'apiKeys.expiry'),
            eq(Schedules.subjectId, keyId),
          ),
        ),
    );
    return row;
  }

  test('a save writes one schedule per key and starts its chain once', async () => {
    const [, , , , , , { syncSchedules }] = await loaded;
    const due = new Date(Date.now() + 3 * 86_400_000);
    const key = await newKey(due);
    const { start, started } = recorder();
    await syncSchedules(orgId, 'apiKeys.expiry', new Date(), start);
    const row = await scheduleOf(key.id);
    expect(row?.dueAt.toISOString()).toBe(due.toISOString());
    expect(row?.startedAt).not.toBeNull();
    expect(started.filter((s) => s.subjectId === key.id)).toEqual([
      { kind: 'apiKeys.expiry', subjectId: key.id, token: row?.token ?? '' },
    ]);
    // Nothing changed: nothing is written or started.
    const again = await syncSchedules(
      orgId,
      'apiKeys.expiry',
      new Date(),
      start,
    );
    expect(again.written).toBe(0);

    // Later: the live chain wakes, sees the date ahead and sleeps again.
    await setExpiry(key.id, new Date(due.getTime() + 86_400_000));
    await syncSchedules(orgId, 'apiKeys.expiry', new Date(), start);
    expect((await scheduleOf(key.id))?.token).toBe(row?.token ?? '');

    // Earlier: a new chain with a new token; the old one stops when it wakes.
    const sooner = new Date(Date.now() + 86_400_000);
    await setExpiry(key.id, sooner);
    await syncSchedules(orgId, 'apiKeys.expiry', new Date(), start);
    const moved = await scheduleOf(key.id);
    expect(moved?.token).not.toBe(row?.token ?? '');
    expect(moved?.dueAt.toISOString()).toBe(sooner.toISOString());

    // Cleared: the schedule goes.
    await setExpiry(key.id, null);
    await syncSchedules(orgId, 'apiKeys.expiry', new Date(), start);
    expect(await scheduleOf(key.id)).toBeUndefined();
  });

  test('a wake does the work when due, once, and only for the live chain', async () => {
    const [
      ,
      { ApiKeys },
      ,
      ,
      ,
      { inTenant },
      { runSchedule, syncSchedules },
      { eq },
    ] = await loaded;
    const due = new Date(Date.now() + 60_000);
    const key = await newKey(due);
    await syncSchedules(orgId, 'apiKeys.expiry', new Date(), recorder().start);
    const row = await scheduleOf(key.id);
    if (!row) throw new Error('no schedule');

    // An older chain ends at its wake.
    expect(
      await runSchedule(orgId, 'apiKeys.expiry', key.id, 'stale-token'),
    ).toEqual({ wakeAt: null });
    // Not due yet: sleep until the date.
    expect(
      await runSchedule(orgId, 'apiKeys.expiry', key.id, row.token),
    ).toEqual({ wakeAt: due.toISOString() });
    // Due: the key is switched off, the event published, the schedule ends.
    takeUndeliveredEvents();
    const after = new Date(due.getTime() + 1);
    expect(
      await runSchedule(orgId, 'apiKeys.expiry', key.id, row.token, after),
    ).toEqual({ wakeAt: null });
    const [stored] = await inTenant(orgId, (tx) =>
      tx.select().from(ApiKeys).where(eq(ApiKeys.id, key.id)),
    );
    expect(stored?.isActive).toBe(false);
    expect(takeUndeliveredEvents().map((e) => e.name)).toEqual([
      'apiKey.expired',
    ]);
    expect(await scheduleOf(key.id)).toBeUndefined();
  });

  test('a far date wakes within a week and hands over', async () => {
    const [, , , , , , { runSchedule, syncSchedules }] = await loaded;
    const { scheduleHopMs } = await import('../src/schedules/kinds');
    const now = new Date();
    const key = await newKey(new Date(now.getTime() + 60 * 86_400_000));
    await syncSchedules(orgId, 'apiKeys.expiry', now, recorder().start);
    const row = await scheduleOf(key.id);
    expect(
      await runSchedule(orgId, 'apiKeys.expiry', key.id, row?.token ?? '', now),
    ).toEqual({
      wakeAt: new Date(now.getTime() + scheduleHopMs).toISOString(),
    });
    await setExpiry(key.id, null);
  });

  test('the reconciliation starts what no host started and restarts a lost chain', async () => {
    const [
      ,
      ,
      ,
      ,
      { Schedules },
      { inTenant },
      { reconcileSchedules, syncSchedules },
      { and, eq },
    ] = await loaded;
    const now = new Date();
    // Written by a host without workflows: no chain yet.
    const waiting = await newKey(new Date(now.getTime() + 86_400_000));
    await syncSchedules(orgId, 'apiKeys.expiry', now, null);
    // A chain that last woke two days ago for a date a day and a half gone.
    const lost = await newKey(new Date(now.getTime() + 2 * 86_400_000));
    await syncSchedules(orgId, 'apiKeys.expiry', now, recorder().start);
    await inTenant(orgId, (tx) =>
      tx
        .update(Schedules)
        .set({
          dueAt: new Date(now.getTime() - 1.5 * 86_400_000),
          startedAt: new Date(now.getTime() - 2 * 86_400_000),
          updatedAt: new Date(now.getTime() - 2 * 86_400_000),
        })
        .where(
          and(
            eq(Schedules.kind, 'apiKeys.expiry'),
            eq(Schedules.subjectId, lost.id),
          ),
        ),
    );
    await inTenant(orgId, (tx) =>
      tx
        .update(Schedules)
        .set({ updatedAt: new Date(now.getTime() - 3_600_000) })
        .where(eq(Schedules.subjectId, waiting.id)),
    );
    const errors: string[] = [];
    const original = console.error;
    console.error = (line: string) => errors.push(line);
    const { start, started } = recorder();
    let summary: Awaited<ReturnType<typeof reconcileSchedules>>;
    try {
      summary = await reconcileSchedules(now, start, [orgId]);
    } finally {
      console.error = original;
    }
    expect(summary).toMatchObject({ failed: 0, restarted: 1, started: 1 });
    expect(started.map((s) => s.subjectId).sort()).toEqual(
      [lost.id, waiting.id].sort(),
    );
    expect(errors.map((line) => JSON.parse(line).code)).toEqual([
      'WORKFLOW_RUN_LOST',
    ]);
    // Both now carry a fresh token and a sign of life.
    expect((await scheduleOf(lost.id))?.startedAt).not.toBeNull();
    expect((await scheduleOf(waiting.id))?.startedAt).not.toBeNull();
  });
});
