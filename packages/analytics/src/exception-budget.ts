// Server exceptions can't flood PostHog error tracking, which has no spending
// limit of its own. In Shuffl, a database overload sent 87,000 exceptions in
// a day (a normal day sends tens), most of the month's 100,000 free ones.
//
// Each server keeps a budget per error group (the `$exception_fingerprint`:
// service, area, type and code). The first `fullPerHour` of a group in a
// clock hour are sent as they are; past that one of every `overflowEvery`.
// Once a server has sent `dailyCeiling` exceptions in a UTC day, across all
// groups, each group sends its first of the day and then 1 in
// `afterCeilingEvery` at random. So every group still reaches PostHog (a new
// one shows at once and still fires "New error group"), and a flood costs a
// few hundred events per server. Groups that change every time can't slip
// past: after `hardCeiling` sent in a day a server keeps 1 in
// `afterCeilingEvery` whatever the group, and only the first `maxGroups`
// groups of the day still send their first whole.
//
// A sent exception carries `sample_rate`, how many it stands for. Inside the
// day's ceiling the skipping is counted (itself plus those skipped since the
// last one sent), so the weight is exact; past it, it is a sampling rate.
//
// Per process, in memory, like the event budget: errors come thickest when
// the database is the thing failing. PostHog's project and per-issue rate
// limits are the hard cap across servers.

export const exceptionBudget = {
  afterCeilingEvery: 1_000,
  dailyCeiling: 300,
  fullPerHour: 5,
  hardCeiling: 600,
  maxGroups: 1_000,
  overflowEvery: 100,
} as const;

const hourMs = 3_600_000;
const dayMs = 24 * hourMs;
type Group = {
  hour: number;
  seenThisHour: number;
  sentToday: number;
  skipped: number;
};
// Cleared each UTC day (yesterday's skipped tail is too stale to fold into
// today's count), so unstable groups can't grow it for long.
const groups = new Map<string, Group>();
let processDay = -1;
let processSentToday = 0;

/** How many exceptions the one sent stands for: 1 inside the budget, the
 * count it carries for those skipped before it, or 0 to leave it out. */
export function exceptionWeight(
  fingerprint: string,
  now = Date.now(),
  random: () => number = Math.random,
) {
  const hour = Math.floor(now / hourMs);
  const day = Math.floor(now / dayMs);
  if (processDay !== day) {
    processDay = day;
    processSentToday = 0;
    groups.clear();
  }
  const {
    afterCeilingEvery,
    dailyCeiling,
    fullPerHour,
    hardCeiling,
    maxGroups,
    overflowEvery,
  } = exceptionBudget;
  const known = groups.has(fingerprint);
  // A group not seen today still sends its first, while the day's groups
  // number fewer than `maxGroups`.
  if (processSentToday >= hardCeiling && (known || groups.size >= maxGroups)) {
    if (random() * afterCeilingEvery >= 1) return 0;
    processSentToday += 1;
    return afterCeilingEvery;
  }
  let group = known ? groups.get(fingerprint) : undefined;
  if (!group) {
    group = { hour, seenThisHour: 0, sentToday: 0, skipped: 0 };
    groups.set(fingerprint, group);
  }
  if (group.hour !== hour) {
    group.hour = hour;
    group.seenThisHour = 0;
  }
  group.seenThisHour += 1;
  if (processSentToday >= dailyCeiling && group.sentToday > 0) {
    // Past the ceiling a group is sampled at random, so low-volume groups
    // still add up on average instead of losing what they skipped.
    if (random() * afterCeilingEvery >= 1) return 0;
    return sendGroup(group, afterCeilingEvery + group.skipped);
  }
  const every =
    processSentToday < dailyCeiling && group.seenThisHour > fullPerHour
      ? overflowEvery
      : 1;
  if (group.skipped + 1 < every) {
    group.skipped += 1;
    return 0;
  }
  return sendGroup(group, group.skipped + 1);
}

function sendGroup(group: Group, weight: number) {
  group.skipped = 0;
  group.sentToday += 1;
  processSentToday += 1;
  return weight;
}

/** Tests only: start every group's budget afresh. */
export function resetExceptionBudget() {
  groups.clear();
  processDay = -1;
  processSentToday = 0;
}
