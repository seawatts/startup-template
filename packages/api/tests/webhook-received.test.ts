import { expect, test } from 'bun:test';
import { sendProductEventsTo } from '@seawatts/analytics/capture';
import {
  recordWebhook,
  routineSampleRate,
  webhookOutcome,
} from '../src/http/webhook-received';

test('outcome follows the status we answered', () => {
  expect(webhookOutcome(200, 'handled')).toBe('handled');
  expect(webhookOutcome(200, 'ignored')).toBe('ignored');
  expect(webhookOutcome(400, 'handled')).toBe('refused');
  expect(webhookOutcome(500, 'handled')).toBe('failed');
});

test('handled and failed deliveries are kept whole; ignored and refused 1 in 100', async () => {
  const seen: { properties: Record<string, unknown> }[] = [];
  sendProductEventsTo((event) => void seen.push(event));
  try {
    const at = performance.now();
    const base = { source: 'stripe' as const, started: at };
    recordWebhook(
      { ...base, handling: 'handled', status: 200, type: 'invoice.paid' },
      () => 0.9,
    );
    recordWebhook({ ...base, handling: 'handled', status: 500 }, () => 0.9);
    // Skipped: past the 1-in-100 draw.
    recordWebhook({ ...base, handling: 'ignored', status: 200 }, () => 0.5);
    recordWebhook({ ...base, handling: 'handled', status: 400 }, () => 0.5);
    // Kept, carrying the rate.
    recordWebhook(
      { ...base, handling: 'ignored', status: 200, type: 'Not A Type!' },
      () => 0,
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
  } finally {
    sendProductEventsTo(null);
  }
  expect(seen.map((event) => event.properties.outcome)).toEqual([
    'handled',
    'failed',
    'ignored',
  ]);
  expect(seen[0]?.properties).toMatchObject({
    event_type: 'invoice.paid',
    sample_rate: 1,
  });
  expect(seen[2]?.properties).toMatchObject({
    event_type: 'other',
    sample_rate: routineSampleRate,
  });
});
