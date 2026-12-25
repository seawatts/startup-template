import { reportServerError } from '@seawatts/analytics/errors';
import { ApiKeys } from '@seawatts/db/schema/api-keys';
import { Schedules } from '@seawatts/db/schema/schedules';
import { inTenant, type Transaction } from '@seawatts/db/transaction';
import { workerDb } from '@seawatts/db/worker-client';
import {
  and,
  eq,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  or,
  sql,
} from 'drizzle-orm';
import { type ScheduleKind, scheduleHopMs, scheduleKinds } from './kinds';
import { type StartSchedule, scheduleStarter } from './start';

// Work due on a date. Each kind says two things: when each of its subjects
// is next due (`due`, read from the subject's own rows, so the date has one
// source), and what to do when that time has come (`run` or `work`,
// idempotent: a second wake changes nothing). A save publishes a domain
// event; its handler calls `syncSchedules`, which writes the schedule and
// starts its chain of workflow runs. A run sleeps until the date, a week at
// most, then continues on the newest release
// (apps/web-app/src/workflows/schedules.ts). docs/agents/events.md.

type Kind = {
  /** How soon to wake again when the subject is still due after its run. */
  retryMs?: number;
  /** When each subject (or the one named) is next due; absent means never. */
  due: (
    tx: Transaction,
    now: Date,
    subjectId?: string,
  ) => Promise<Map<string, Date>>;
} & (
  | {
      /** The subject's time has come: quick work, in the schedule's transaction. */
      run: (
        tx: Transaction,
        organizationId: string,
        subjectId: string,
        now: Date,
      ) => Promise<unknown>;
    }
  | {
      /**
       * The subject's time has come: slow work (a model, another system, an
       * event to publish after commit), outside any transaction, so no
       * connection waits on it.
       */
      work: (
        organizationId: string,
        subjectId: string,
        now: Date,
      ) => Promise<unknown>;
    }
);

const kinds: Record<ScheduleKind, Kind> = {
  'apiKeys.expiry': {
    due: async (tx, _now, subjectId) => {
      const rows = await tx
        .select({ expiresAt: ApiKeys.expiresAt, id: ApiKeys.id })
        .from(ApiKeys)
        .where(
          and(
            eq(ApiKeys.isActive, true),
            isNotNull(ApiKeys.expiresAt),
            subjectId ? eq(ApiKeys.id, subjectId) : undefined,
          ),
        );
      return new Map(
        rows.flatMap((row) => (row.expiresAt ? [[row.id, row.expiresAt]] : [])),
      );
    },
    work: async (organizationId, apiKeyId, now) => {
      const { expireApiKeyIfDue } = await import('../services/api-key-expiry');
      const result = await expireApiKeyIfDue(apiKeyId, now);
      if (result.status !== 'expired') return result;
      const { publishEvent } = await import('../events/publish');
      await publishEvent('apiKey.expired', { apiKeyId, organizationId });
      return result;
    },
  },
};

// A subject that says it is due in the past right after its run would wake
// in a loop; it waits this long instead.
const retryMs = 10 * 60 * 1000;
// A schedule first written this long after its date means a save did not
// publish its event: the backstop reports it.
const lateMs = 2 * 60 * 60 * 1000;
const dayMs = 24 * 60 * 60 * 1000;
// The most chains one reconciliation starts: each start is a workflow call,
// and the cron has a few minutes for everything.
const reconcileChainBudget = 400;

const sameTime = (a: Date, b: Date) => a.getTime() === b.getTime();
const asWorker = { client: workerDb };

// A repair means something upstream failed (a lost run, a missed start), so
// it is an error with a stable code, one group per kind of repair
// (docs/agents/observability.md).
class BackstopRepair extends Error {
  override name = 'BackstopRepair';
}
function reportRepair(code: string, area: string, count: number) {
  void reportServerError(new BackstopRepair(`${count} repaired`), {
    area,
    code,
    service: 'worker',
  });
}

const one = (kind: string, subjectId: string) =>
  and(eq(Schedules.kind, kind), eq(Schedules.subjectId, subjectId));

/**
 * Make an organization's schedules of one kind match what its subjects say
 * is due, and start the chains of the ones written now. Idempotent: a
 * second call writes and starts nothing. Returns how many chains it wrote,
 * how many it started and how many of those were already late.
 */
export async function syncSchedules(
  organizationId: string,
  kind: ScheduleKind,
  now = new Date(),
  start: StartSchedule | null = scheduleStarter(),
) {
  const fresh = await inTenant(
    organizationId,
    async (tx) => {
      const wanted = await kinds[kind].due(tx, now);
      const existing = await tx
        .select()
        .from(Schedules)
        .where(
          and(
            eq(Schedules.organizationId, organizationId),
            eq(Schedules.kind, kind),
          ),
        )
        .for('update');
      const fresh: { late: boolean; subjectId: string; token: string }[] = [];
      for (const row of existing) {
        const dueAt = wanted.get(row.subjectId);
        wanted.delete(row.subjectId);
        const where = one(kind, row.subjectId);
        if (!dueAt) await tx.delete(Schedules).where(where);
        else if (sameTime(dueAt, row.dueAt)) continue;
        // A later date needs no new chain: the live one wakes, sees the
        // date ahead and sleeps again. Unless the chain is gone: its date
        // passed long ago and it hasn't woken since. Moving the date on
        // would hide it from the reconciliation for as long as saves come.
        else if (
          dueAt > row.dueAt &&
          row.startedAt &&
          !(
            row.dueAt.getTime() < now.getTime() - lateMs &&
            row.startedAt.getTime() < now.getTime() - lateMs
          )
        )
          await tx
            .update(Schedules)
            .set({ dueAt, updatedAt: now })
            .where(where);
        else {
          const token = crypto.randomUUID();
          await tx
            .update(Schedules)
            .set({ dueAt, startedAt: null, token, updatedAt: now })
            .where(where);
          fresh.push({ late: false, subjectId: row.subjectId, token });
        }
      }
      for (const [subjectId, dueAt] of wanted) {
        const token = crypto.randomUUID();
        await tx.insert(Schedules).values({
          dueAt,
          kind,
          organizationId,
          subjectId,
          token,
          updatedAt: now,
        });
        fresh.push({
          late: dueAt.getTime() < now.getTime() - lateMs,
          subjectId,
          token,
        });
      }
      return fresh;
    },
    asWorker,
  );
  const late = fresh.filter((row) => row.late).length;
  if (!start) return { late, started: 0, written: fresh.length };
  for (const { subjectId, token } of fresh)
    await startChain(organizationId, kind, subjectId, token, start);
  return { late, started: fresh.length, written: fresh.length };
}

async function startChain(
  organizationId: string,
  kind: ScheduleKind,
  subjectId: string,
  token: string,
  start: StartSchedule,
) {
  await start(organizationId, kind, subjectId, token);
  await inTenant(
    organizationId,
    (tx) =>
      tx
        .update(Schedules)
        .set({ startedAt: new Date() })
        .where(and(one(kind, subjectId), eq(Schedules.token, token))),
    asWorker,
  );
}

/**
 * One wake of a schedule: do the work if its time has come and say when to
 * wake next. `wakeAt` null ends the chain: another chain replaced this one,
 * or the subject has nothing ahead.
 */
export async function runSchedule(
  organizationId: string,
  kind: ScheduleKind,
  subjectId: string,
  token: string,
  now = new Date(),
  // False when a host runs what is due itself: no chain is known to be alive.
  chain = true,
): Promise<{ wakeAt: string | null }> {
  if (!scheduleKinds.includes(kind)) return { wakeAt: null };
  const spec = kinds[kind];
  const where = one(kind, subjectId);
  const hop = new Date(now.getTime() + scheduleHopMs);
  const wake = (dueAt: Date) => ({
    wakeAt: new Date(Math.min(dueAt.getTime(), hop.getTime())).toISOString(),
  });
  // The subject says when it is due next; the schedule ends when it has
  // nothing ahead.
  const plan = async (tx: Transaction, startedAt: Date | null) => {
    const next = (await spec.due(tx, now, subjectId)).get(subjectId);
    if (!next) {
      await tx.delete(Schedules).where(where);
      return { wakeAt: null };
    }
    await tx
      .update(Schedules)
      .set({ dueAt: next, startedAt: chain ? now : startedAt, updatedAt: now })
      .where(where);
    return wake(
      next > now ? next : new Date(now.getTime() + (spec.retryMs ?? retryMs)),
    );
  };
  const first = await inTenant(
    organizationId,
    async (tx) => {
      const [schedule] = await tx
        .select()
        .from(Schedules)
        .where(where)
        .for('update');
      if (schedule?.token !== token) return { wakeAt: null };
      if (schedule.dueAt > now) {
        // Every wake stamps `startedAt`, also a hop that finds the date
        // still ahead: the reconciliation reads it as the chain's last sign
        // of life.
        if (chain)
          await tx.update(Schedules).set({ startedAt: now }).where(where);
        return wake(schedule.dueAt);
      }
      if ('work' in spec) return 'work' as const;
      await spec.run(tx, organizationId, subjectId, now);
      return plan(tx, schedule.startedAt);
    },
    asWorker,
  );
  if (first !== 'work' || !('work' in spec))
    return first as { wakeAt: string | null };
  // Slow work holds no transaction and no lock. It is idempotent, and only
  // the chain that still holds the token plans the next wake.
  await spec.work(organizationId, subjectId, now);
  return inTenant(
    organizationId,
    async (tx) => {
      const [schedule] = await tx
        .select()
        .from(Schedules)
        .where(where)
        .for('update');
      if (schedule?.token !== token) return { wakeAt: null };
      return plan(tx, schedule.startedAt);
    },
    asWorker,
  );
}

/**
 * Run every schedule of an organization whose time has come, here and now,
 * as its chains would. For hosts without workflows: tests, and scripts that
 * move the clock.
 */
export async function runDueSchedules(
  organizationId: string,
  now = new Date(),
) {
  let ran = 0;
  const seen = new Set<string>();
  for (;;) {
    const due = await inTenant(
      organizationId,
      (tx) =>
        tx
          .select()
          .from(Schedules)
          .where(
            and(
              eq(Schedules.organizationId, organizationId),
              lte(Schedules.dueAt, now),
            ),
          ),
      asWorker,
    );
    const key = (row: (typeof due)[number]) =>
      `${row.kind}:${row.subjectId}:${row.dueAt.getTime()}`;
    const next = due.filter((row) => !seen.has(key(row)));
    if (!next.length) return ran;
    for (const row of next) {
      seen.add(key(row));
      await runSchedule(
        organizationId,
        row.kind as ScheduleKind,
        row.subjectId,
        row.token,
        now,
        false,
      );
      ran++;
    }
  }
}

/**
 * The organization went live again or a backstop did a subject's work
 * itself, so its chains are known to be gone: every schedule (or the
 * subjects named) gets a new chain; the old ones end when they wake and
 * find the token changed. Idempotent: a second call only replaces them again.
 */
export async function wakeSchedules(
  organizationId: string,
  now = new Date(),
  start: StartSchedule | null = scheduleStarter(),
  only?: { kind: ScheduleKind; subjectIds: readonly string[] },
) {
  if (only && !only.subjectIds.length) return { started: 0, woken: 0 };
  const woken = await inTenant(
    organizationId,
    async (tx) => {
      const rows = await tx
        .select({ kind: Schedules.kind, subjectId: Schedules.subjectId })
        .from(Schedules)
        .where(
          and(
            eq(Schedules.organizationId, organizationId),
            only
              ? and(
                  eq(Schedules.kind, only.kind),
                  inArray(Schedules.subjectId, [...only.subjectIds]),
                )
              : undefined,
          ),
        )
        .for('update');
      const woken: { kind: string; subjectId: string; token: string }[] = [];
      for (const row of rows) {
        const token = crypto.randomUUID();
        await tx
          .update(Schedules)
          .set({ startedAt: null, token, updatedAt: now })
          .where(one(row.kind, row.subjectId));
        woken.push({ ...row, token });
      }
      return woken;
    },
    asWorker,
  );
  // Without workflows (a script, a test) the rows wait for the
  // reconciliation, which starts them.
  if (!start) return { started: 0, woken: woken.length };
  for (const row of woken)
    await startChain(
      organizationId,
      row.kind as ScheduleKind,
      row.subjectId,
      row.token,
      start,
    );
  return { started: woken.length, woken: woken.length };
}

/**
 * The reconciliation of chains, run by the cron, in two parts.
 *
 * A schedule with no chain yet (`startedAt` null) was written by a host
 * that starts none (a script, a seed), or its start failed. Starting it is
 * this pass's job, so it is not reported.
 *
 * A schedule whose chain was started and has shown no sign of life for a
 * day past its date, or a day past its longest sleep, lost its workflow
 * run: it gets a new chain and is reported (`WORKFLOW_RUN_LOST`), because a
 * run should never be lost. The usual cause is a deleted deployment: a run
 * lives on the deployment that started it, and deleting that deployment
 * ends the run without an error (docs/agents/releases.md).
 */
export async function reconcileSchedules(
  now = new Date(),
  start: StartSchedule | null = scheduleStarter(),
  // Tests look at their own organizations only.
  only?: readonly string[],
) {
  const summary = { failed: 0, organizations: 0, restarted: 0, started: 0 };
  if (!start) return summary;
  // A Date inside raw SQL fails in postgres.js: send the ISO text and cast.
  const organizations = await workerDb.execute<{ organization_id: string }>(
    sql`select organization_id from "startup_template".schedule_repair_tenants(${now.toISOString()}::timestamptz)`,
  );
  for (const { organization_id: organizationId } of organizations) {
    if (only && !only.includes(organizationId)) continue;
    // After a deployment purge many chains are due a restart at once; the
    // next pass takes the rest, so the cron finishes in time.
    const budget = reconcileChainBudget - summary.restarted - summary.started;
    if (budget <= 0) break;
    summary.organizations++;
    try {
      const chains = await inTenant(
        organizationId,
        async (tx) => {
          const rows = await tx
            .select()
            .from(Schedules)
            .where(
              and(
                eq(Schedules.organizationId, organizationId),
                // A chain written or restarted moments ago gets its chance.
                lt(Schedules.updatedAt, new Date(now.getTime() - retryMs)),
                or(
                  isNull(Schedules.startedAt),
                  and(
                    lt(Schedules.dueAt, new Date(now.getTime() - dayMs)),
                    lt(Schedules.startedAt, new Date(now.getTime() - dayMs)),
                  ),
                  // A live chain wakes at least once a hop, whatever its
                  // date, so one silent for a day past that is gone.
                  lt(
                    Schedules.startedAt,
                    new Date(now.getTime() - scheduleHopMs - dayMs),
                  ),
                ),
              ),
            )
            .limit(Math.min(200, budget))
            .for('update');
          const chains: {
            kind: string;
            lost: boolean;
            subjectId: string;
            token: string;
          }[] = [];
          for (const row of rows) {
            const token = crypto.randomUUID();
            await tx
              .update(Schedules)
              .set({ startedAt: null, token, updatedAt: now })
              .where(one(row.kind, row.subjectId));
            chains.push({
              kind: row.kind,
              lost: row.startedAt !== null,
              subjectId: row.subjectId,
              token,
            });
          }
          return chains;
        },
        asWorker,
      );
      for (const row of chains)
        await startChain(
          organizationId,
          row.kind as ScheduleKind,
          row.subjectId,
          row.token,
          start,
        );
      const lost = chains.filter((row) => row.lost).length;
      summary.restarted += lost;
      summary.started += chains.length - lost;
      if (lost) reportRepair('WORKFLOW_RUN_LOST', 'cron.schedules', lost);
    } catch (error) {
      summary.failed++;
      void reportServerError(error, {
        area: 'cron.schedules',
        code: 'RECONCILE_FAILED',
        organizationId,
        service: 'worker',
      });
    }
  }
  return summary;
}

/**
 * The backstop for some kinds, in the organizations named: write the
 * schedules a save should have written and report the ones that were
 * already late (`SCHEDULE_MISSED`), because a late one means a save did not
 * publish its event.
 */
export async function reconcileScheduleKinds(
  organizationIds: readonly string[],
  scheduled: readonly ScheduleKind[],
  area: string,
  now = new Date(),
) {
  const summary = { failed: 0, late: 0, started: 0 };
  for (const organizationId of organizationIds)
    try {
      for (const kind of scheduled) {
        const result = await syncSchedules(organizationId, kind, now);
        summary.late += result.late;
        summary.started += result.started;
      }
    } catch (error) {
      summary.failed++;
      console.error(
        JSON.stringify({
          area,
          error: error instanceof Error ? error.message : String(error),
          event: 'server_error',
        }),
      );
    }
  if (summary.late)
    reportRepair('SCHEDULE_MISSED', `${area}.repaired`, summary.late);
  return summary;
}
