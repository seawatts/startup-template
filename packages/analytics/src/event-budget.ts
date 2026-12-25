// No single event type may flood PostHog. In Shuffl, one Slack webhook flood
// sent 1.1M events in a day (the project normally sent about 2,000) and used
// up the month's free analytics allowance, which stopped every other event
// until the reset.
//
// Each server keeps a budget per event name. The first `fullPerHour` of an
// event in a clock hour are sent as they are; past that only 1 in
// `overflowRate` is sent. Once a server has sent `dailyCeiling` of one event
// in a UTC day, every further one is kept 1 in `afterCeilingRate`. A kept
// event carries `sample_rate` (how many it stands for), so counts scale back
// up: sum `sample_rate`, not `count()`.
//
// The budget is per process, kept in memory: shared counting would put a
// database write on every event, and capturing must stay cheap.

export const productEventBudget = {
  afterCeilingRate: 1_000,
  dailyCeiling: 5_000,
  fullPerHour: 500,
  overflowRate: 100,
} as const;

const hourMs = 3_600_000;
const dayMs = 24 * hourMs;
type Entry = {
  day: number;
  hour: number;
  seenThisHour: number;
  sentToday: number;
};
const counts = new Map<string, Entry>();

/** How many of this event the one sent stands for: 1 inside the budget, the
 * sampling rate for a kept overflow event, or 0 to leave it out. */
export function productEventWeight(
  event: string,
  now = Date.now(),
  random: () => number = Math.random,
): number {
  const hour = Math.floor(now / hourMs);
  const day = Math.floor(now / dayMs);
  let entry = counts.get(event);
  if (!entry) {
    entry = { day, hour, seenThisHour: 0, sentToday: 0 };
    counts.set(event, entry);
  }
  if (entry.day !== day) {
    entry.day = day;
    entry.sentToday = 0;
  }
  if (entry.hour !== hour) {
    entry.hour = hour;
    entry.seenThisHour = 0;
  }
  entry.seenThisHour += 1;
  const { afterCeilingRate, dailyCeiling, fullPerHour, overflowRate } =
    productEventBudget;
  const rate =
    entry.sentToday >= dailyCeiling
      ? afterCeilingRate
      : entry.seenThisHour <= fullPerHour
        ? 1
        : overflowRate;
  if (rate > 1 && random() * rate >= 1) return 0;
  entry.sentToday += 1;
  return rate;
}

/** Tests only: start every event's budget afresh. */
export function resetProductEventBudget() {
  counts.clear();
}
