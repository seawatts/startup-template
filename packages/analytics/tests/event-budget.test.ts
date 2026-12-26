import { afterEach, expect, test } from 'bun:test';
import { captureProductEvent, sendProductEventsTo } from '../src/capture';
import {
  productEventBudget,
  productEventWeight,
  resetProductEventBudget,
} from '../src/event-budget';

// One event type must not push out the others: past its budget an event is
// sampled and carries the rate.

afterEach(resetProductEventBudget);

const hour = Date.UTC(2026, 11, 14, 10);
const hourMs = 3_600_000;
const { afterCeilingRate, dailyCeiling, fullPerHour, overflowRate } =
  productEventBudget;

test('an hour inside the budget is sent whole', () => {
  for (let i = 0; i < fullPerHour; i += 1)
    expect(productEventWeight('procedure_timed', hour + i)).toBe(1);
});

test('past the hourly budget one in overflowRate is kept, carrying the rate', () => {
  for (let i = 0; i < fullPerHour; i += 1)
    productEventWeight('webhook_received', hour);
  expect(productEventWeight('webhook_received', hour, () => 0)).toBe(
    overflowRate,
  );
  expect(productEventWeight('webhook_received', hour, () => 0.5)).toBe(0);
  // Another event keeps its own budget.
  expect(productEventWeight('link_created', hour, () => 0.5)).toBe(1);
  // The next hour starts afresh.
  expect(productEventWeight('webhook_received', hour + hourMs, () => 0.5)).toBe(
    1,
  );
});

test('past the daily ceiling every event is kept 1 in afterCeilingRate until the next day', () => {
  let at = hour;
  for (let sent = 0; sent < dailyCeiling; at += hourMs)
    for (let i = 0; i < fullPerHour && sent < dailyCeiling; i += 1, sent += 1)
      productEventWeight('webhook_received', at);
  const later = at + hourMs;
  expect(productEventWeight('webhook_received', later, () => 0)).toBe(
    afterCeilingRate,
  );
  expect(productEventWeight('webhook_received', later, () => 0.01)).toBe(0);
  const tomorrow = Date.UTC(2026, 11, 15, 1);
  expect(productEventWeight('webhook_received', tomorrow, () => 0.5)).toBe(1);
});

test('a flood of 1.1M in a day sends a few thousand and scales back to the real volume', () => {
  let sent = 0;
  let estimated = 0;
  const day = Date.UTC(2026, 11, 14);
  const perHour = 46_000;
  for (let h = 0; h < 24; h += 1)
    for (let i = 0; i < perHour; i += 1) {
      const weight = productEventWeight('webhook_received', day + h * hourMs);
      if (weight) sent += 1;
      estimated += weight;
    }
  expect(sent).toBeLessThan(8_000);
  const real = 24 * perHour;
  expect(Math.abs(estimated - real) / real).toBeLessThan(0.1);
});

test('captured overflow events carry sample_rate, multiplied with an earlier one', async () => {
  const seen: { properties: Record<string, unknown> }[] = [];
  const random = Math.random;
  Math.random = () => 0;
  sendProductEventsTo((event) => void seen.push(event), { budget: true });
  try {
    for (let i = 0; i < fullPerHour + 1; i += 1)
      await captureProductEvent({
        event: 'webhook_received',
        properties: { outcome: 'ignored', sample_rate: 100 },
        surface: 'api',
      });
  } finally {
    Math.random = random;
    sendProductEventsTo(null);
  }
  expect(seen).toHaveLength(fullPerHour + 1);
  expect(seen[0]?.properties.sample_rate).toBe(100);
  expect(seen.at(-1)?.properties.sample_rate).toBe(100 * overflowRate);
});

test('test sinks skip the budget unless a test asks for it', async () => {
  const seen: unknown[] = [];
  sendProductEventsTo((event) => void seen.push(event));
  try {
    for (let i = 0; i < fullPerHour + 10; i += 1)
      await captureProductEvent({ event: 'link_created', surface: 'web' });
  } finally {
    sendProductEventsTo(null);
  }
  expect(seen).toHaveLength(fullPerHour + 10);
});
