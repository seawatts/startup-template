// The kinds of schedule: work due on a date, one schedule per subject. This
// file imports nothing: the workflow that runs a schedule names its kind
// inside the workflow sandbox.
export const scheduleKinds = [
  /** An API key with an expiry: switch it off when it is due. */
  'apiKeys.expiry',
] as const;
export type ScheduleKind = (typeof scheduleKinds)[number];

/** No run sleeps longer: a run stays on the release that started it. */
export const scheduleHopMs = 7 * 24 * 60 * 60 * 1000;
