import type { ScheduleKind } from './kinds';

/** How the host starts a schedule's chain. */
export type StartSchedule = (
  organizationId: string,
  kind: ScheduleKind,
  subjectId: string,
  token: string,
) => Promise<unknown>;

// On globalThis, not in this module: the app wires this from its
// instrumentation, which the bundler may load apart from the routes that save.
const slot = Symbol.for('startup-template.schedules.start');
type Registry = { [slot]?: StartSchedule | null };

/**
 * The host says how a schedule's chain starts. The web app starts a durable
 * workflow (apps/web-app/src/instrumentation.ts). A host that wires nothing
 * (tests, scripts, seeds) keeps the row: tests run what is due with
 * `runDueSchedules`, and the reconciliation starts the chain where there are
 * workflows.
 */
export function wireSchedules(start: StartSchedule | null) {
  (globalThis as Registry)[slot] = start;
}

export const scheduleStarter = () => (globalThis as Registry)[slot] ?? null;
