import { waitUntil } from '@vercel/functions';
import { productEventWeight } from './event-budget';
import { canSendLogRecords, sampleRate, sendLogRecord } from './log-records';
import {
  type ProductEventName,
  type ProductEventProperties,
  type ProductSurface,
  productEventProperties,
} from './product-events';

// Server-side product events. Capture after the action has committed.
// Sending is best effort: it never throws, never delays the response (the
// send is kept alive past it with `waitUntil`) and does nothing where no
// receiver is configured (log-records.ts).

export type ProductEvent<Name extends ProductEventName = ProductEventName> = {
  event: Name;
  /** Opaque ids only. With neither, the event is anonymous. */
  userId?: string | null;
  organizationId?: string | null;
  surface: ProductSurface;
  properties?: ProductEventProperties<Name>;
  /** The same key makes a retried event count once. */
  dedupeKey?: string;
};

export type SentEvent = {
  event: ProductEventName;
  organizationId?: string;
  properties: Record<string, boolean | number | string>;
  userId?: string;
  uuid?: string;
};
type Sink = (event: SentEvent) => void | Promise<void>;

// Tests replace the sender to see what would be sent. A test sink skips the
// per-event budget (a suite captures many events in one process) unless the
// test asks for it.
let sink: Sink | null = null;
let budgetInSink = false;
export function sendProductEventsTo(
  next: Sink | null,
  options: { budget?: boolean } = {},
) {
  sink = next;
  budgetInSink = options.budget ?? false;
}

async function send(sent: SentEvent) {
  if (sink) return sink(sent);
  if (!canSendLogRecords()) return;
  const { sample_rate: weight, ...properties } = sent.properties;
  await sendLogRecord({
    attributes: {
      ...properties,
      // A retry of ours can reach a receiver that already has the event.
      'log.record.uid': sent.uuid ?? crypto.randomUUID(),
      'organization.id': sent.organizationId,
      sample_rate: sampleRate(Number(weight ?? 1)),
      'user.id': sent.userId,
    },
    eventName: sent.event,
  });
}

export function captureProductEvent<Name extends ProductEventName>(
  input: ProductEvent<Name>,
) {
  // Past its budget an event is kept 1 in N and carries N (event-budget.ts).
  const weight = sink && !budgetInSink ? 1 : productEventWeight(input.event);
  if (weight === 0) return Promise.resolve();
  const properties = productEventProperties(input.event, input.properties);
  // A caller that already sampled (a webhook kept 1 in 100) passes its rate;
  // the budget's multiplies it.
  const earlier =
    typeof properties.sample_rate === 'number' && properties.sample_rate > 1
      ? properties.sample_rate
      : 1;
  const sent: SentEvent = {
    event: input.event,
    properties: {
      ...properties,
      surface: input.surface,
      ...(earlier * weight > 1 ? { sample_rate: earlier * weight } : {}),
    },
    ...(input.organizationId ? { organizationId: input.organizationId } : {}),
    ...(input.userId ? { userId: input.userId } : {}),
    ...(input.dedupeKey ? { uuid: dedupeUuid(input.dedupeKey) } : {}),
  };
  const done = Promise.resolve()
    .then(() => send(sent))
    .catch((error) => {
      console.error(
        JSON.stringify({
          error: error instanceof Error ? error.message : String(error),
          event: 'product_event_unsent',
          name: input.event,
        }),
      );
    });
  waitUntil(done);
  return done;
}

// A stable UUID-shaped id from a key, so a retry sends the same one.
function dedupeUuid(key: string) {
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let index = 0; index < key.length; index++) {
    const code = key.charCodeAt(index);
    a = Math.imul(a ^ code, 0x01000193) >>> 0;
    b = Math.imul(b + code, 0x85ebca6b) >>> 0;
  }
  const hex = [a, b, a ^ b, Math.imul(a, b) >>> 0]
    .map((part) => (part >>> 0).toString(16).padStart(8, '0'))
    .join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
