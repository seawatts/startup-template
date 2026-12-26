import { afterEach, expect, test } from 'bun:test';
import {
  reportServerError,
  type SentError,
  sendServerErrorsTo,
} from '../src/errors';
import {
  exceptionBudget,
  exceptionWeight,
  resetExceptionBudget,
} from '../src/exception-budget';

// A database overload sent 87,000 exceptions in a day and used most of the
// month's free error tracking. Past its budget an error group is thinned, and
// what is sent carries how many it stands for.

afterEach(resetExceptionBudget);

const hour = Date.UTC(2026, 11, 14, 10);
const hourMs = 3_600_000;
const {
  afterCeilingEvery,
  dailyCeiling,
  fullPerHour,
  hardCeiling,
  maxGroups,
  overflowEvery,
} = exceptionBudget;

test('the first of a group each hour are sent whole', () => {
  for (let i = 0; i < fullPerHour; i += 1)
    expect(exceptionWeight('srv-a', hour + i)).toBe(1);
  expect(exceptionWeight('srv-b', hour)).toBe(1);
});

test('past the hourly budget one in overflowEvery is sent, counting the skipped', () => {
  for (let i = 0; i < fullPerHour; i += 1) exceptionWeight('srv-a', hour);
  const weights = Array.from({ length: overflowEvery }, () =>
    exceptionWeight('srv-a', hour),
  );
  expect(weights.filter((weight) => weight === 0)).toHaveLength(
    overflowEvery - 1,
  );
  expect(weights.at(-1)).toBe(overflowEvery);
  // Another group keeps its own budget.
  expect(exceptionWeight('srv-b', hour)).toBe(1);
});

test('a new hour sends whole again and folds in the skipped tail', () => {
  for (let i = 0; i < fullPerHour + 10; i += 1) exceptionWeight('srv-a', hour);
  expect(exceptionWeight('srv-a', hour + hourMs)).toBe(11);
  expect(exceptionWeight('srv-a', hour + hourMs)).toBe(1);
});

test('past the daily ceiling each group sends its first, then 1 in afterCeilingEvery at random', () => {
  for (let i = 0; i < dailyCeiling; i += 1)
    exceptionWeight(`srv-${i}`, hour + i);
  expect(exceptionWeight('srv-new', hour, () => 0.5)).toBe(1);
  // A known group is thinned even at the start of a new hour.
  const later = hour + hourMs;
  expect(exceptionWeight('srv-new', later, () => 0.5)).toBe(0);
  expect(exceptionWeight('srv-new', later, () => 0)).toBe(afterCeilingEvery);
});

test('past the hard ceiling groups that change every time are sampled', () => {
  for (let i = 0; i < hardCeiling; i += 1) exceptionWeight(`srv-${i}`, hour);
  // A group not seen today still shows once, up to maxGroups of them.
  expect(exceptionWeight('srv-unseen', hour, () => 0.5)).toBe(1);
  for (let i = 0; i < maxGroups; i += 1)
    exceptionWeight(`srv-more-${i}`, hour, () => 0.5);
  expect(exceptionWeight('srv-one-more', hour, () => 0.5)).toBe(0);
  expect(exceptionWeight('srv-one-more', hour, () => 0)).toBe(
    afterCeilingEvery,
  );
  // The next UTC day starts afresh.
  expect(exceptionWeight('srv-0', Date.UTC(2026, 11, 15, 1), () => 0.5)).toBe(
    1,
  );
});

test('a day like a database overload costs a few hundred events per server and still adds up', () => {
  // 67,116 of the busiest group over 13 hours, then 20,000 more spread over
  // 183 other groups (the real day had 184 groups, 87,410 exceptions).
  let sent = 0;
  let counted = 0;
  let total = 0;
  const seen = new Set<string>();
  // A seeded generator, so the sampled part is the same every run.
  let seed = 87_410;
  const random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
  const send = (group: string, at: number) => {
    total += 1;
    const weight = exceptionWeight(group, at, random);
    if (weight === 0) return;
    sent += 1;
    counted += weight;
    seen.add(group);
  };
  const start = Date.UTC(2026, 11, 14, 8);
  for (let h = 0; h < 13; h += 1) {
    const at = start + h * hourMs;
    for (let i = 0; i < 67_116 / 13; i += 1) send('srv-slack', at);
    for (let g = 0; g < 183; g += 1)
      for (let i = 0; i < 8; i += 1) send(`srv-other-${g}`, at);
  }
  expect(sent).toBeLessThan(1_000);
  expect(seen.size).toBe(184);
  // The weights add back up to about the real number (past the ceiling
  // they are a sample, so within about a quarter).
  expect(counted / total).toBeGreaterThan(0.7);
  expect(counted / total).toBeLessThan(1.3);
});

test('a reported error is logged always, sent with its group and sample_rate, and skipped past the budget', async () => {
  const sent: SentError[] = [];
  const lines: string[] = [];
  const log = console.error;
  console.error = (line: string) => lines.push(line);
  sendServerErrorsTo((error) => void sent.push(error));
  const results: string[] = [];
  try {
    for (let i = 0; i < fullPerHour + overflowEvery; i += 1)
      results.push(
        await reportServerError(
          new TypeError(
            'No "secret text" here for secret@example.com\nparams: secret',
          ),
          { area: 'cron.schedules', code: 'RECONCILE_FAILED' },
          hour,
        ),
      );
  } finally {
    console.error = log;
    sendServerErrorsTo(null);
  }
  expect(results.filter((result) => result === 'sent')).toHaveLength(
    fullPerHour + 1,
  );
  expect(results.filter((result) => result === 'skipped')).toHaveLength(
    overflowEvery - 1,
  );
  expect(lines).toHaveLength(fullPerHour + overflowEvery);
  expect(JSON.parse(lines[0] ?? '{}')).toEqual({
    area: 'cron.schedules',
    code: 'RECONCILE_FAILED',
    event: 'server.error',
    message: 'No … here for …',
    service: 'web',
    type: 'TypeError',
  });
  expect(sent[0]?.fingerprint).toBe(
    'web:cron.schedules:TypeError:RECONCILE_FAILED',
  );
  expect(sent.at(-1)?.weight).toBe(overflowEvery);
  expect(sent[0]?.message).toBe('No … here for …');
  expect(sent[0]?.stack).toStartWith('    at ');
  // Neither the line nor what is sent holds a person's words.
  expect(lines.join('') + JSON.stringify(sent)).not.toContain('secret');
});
