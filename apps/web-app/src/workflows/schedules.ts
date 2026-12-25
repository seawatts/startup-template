import type { ScheduleKind } from '@seawatts/api/schedules/kinds';
import { sleep } from 'workflow';

async function wake(
  organizationId: string,
  kind: ScheduleKind,
  subjectId: string,
  token: string,
) {
  'use step';
  const { runSchedule } = await import('@seawatts/api/schedules/run');
  return runSchedule(organizationId, kind, subjectId, token);
}

async function continueOnLatest(
  organizationId: string,
  kind: ScheduleKind,
  subjectId: string,
  token: string,
): Promise<string> {
  'use step';
  const { start } = await import('workflow/api');
  const run = await start(
    scheduleWorkflow,
    [organizationId, kind, subjectId, token],
    { deploymentId: 'latest' },
  );
  return run.runId;
}

// One schedule: the dated work of one subject, such as an API key's expiry.
// A run does the work if its time has come, sleeps until the next date or a
// week, whichever is sooner, and hands over to a new run. A run stays on the
// release that started it, so the hand-over is what keeps a schedule that
// lasts months on current code: after the sleep the old release only starts
// the next run. The name, file and arguments of this workflow are that
// hand-over's contract; keep them (docs/agents/events.md).
export async function scheduleWorkflow(
  organizationId: string,
  kind: ScheduleKind,
  subjectId: string,
  token: string,
): Promise<{ continuedAs: string } | { ended: true }> {
  'use workflow';
  const { wakeAt } = await wake(organizationId, kind, subjectId, token);
  // Replaced by a newer chain, or the subject has nothing ahead.
  if (!wakeAt) return { ended: true };
  await sleep(new Date(wakeAt));
  return {
    continuedAs: await continueOnLatest(organizationId, kind, subjectId, token),
  };
}
