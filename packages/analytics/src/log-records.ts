import { waitUntil } from '@vercel/functions';

// Events and errors leave the server as OpenTelemetry log records, the open
// standard for them, to the address the host puts in the environment. On
// seacloud that needs no key; without the address nothing is sent.
// Everything a server sends within a moment goes in one request, because the
// receiver counts requests.

type Value = boolean | number | string;
export type LogRecord = {
  /** Absent for an error, which is known by its `exception.*` attributes. */
  eventName?: string;
  attributes: Record<string, Value | null | undefined>;
};

const batchMs = 250;
const mostPerRequest = 500;
/** While the receiver is away the newest beyond this many are dropped. */
const mostWaiting = 5_000;
const retryAfterMs = [1_000, 5_000];

let waiting: ReturnType<typeof encoded>[] = [];
let sending: Promise<void> | null = null;

export const canSendLogRecords = () =>
  Boolean(process.env.OTEL_EXPORTER_OTLP_LOGS_ENDPOINT);

/** Never throws. Resolves once the record's batch was answered or given up on;
 * nobody has to wait for that, the server stays up for it. */
export function sendLogRecord(record: LogRecord): Promise<void> {
  if (!canSendLogRecords() || waiting.length >= mostWaiting)
    return Promise.resolve();
  waiting.push(encoded(record));
  if (!sending) {
    sending = sendSoon();
    waitUntil(sending);
  }
  return sending;
}

async function sendSoon() {
  await pause(batchMs);
  const records = waiting;
  waiting = [];
  // What arrives from here on starts the next batch.
  sending = null;
  for (let from = 0; from < records.length; from += mostPerRequest)
    await post(records.slice(from, from + mostPerRequest));
}

async function post(logRecords: ReturnType<typeof encoded>[]) {
  const endpoint = process.env.OTEL_EXPORTER_OTLP_LOGS_ENDPOINT;
  if (!endpoint) return;
  const body = JSON.stringify({
    resourceLogs: [{ scopeLogs: [{ logRecords }] }],
  });
  for (let attempt = 0; ; attempt += 1) {
    let outcome: string;
    try {
      const response = await fetch(endpoint, {
        body,
        headers: { 'content-type': 'application/json' },
        method: 'POST',
        signal: AbortSignal.timeout(10_000),
      });
      // Read to the end, so the connection can be used again.
      await response.text();
      if (response.ok) return;
      outcome = `HTTP_${response.status}`;
      // Anything else would be refused again.
      if (response.status !== 429 && response.status < 500) {
        unsent(logRecords.length, outcome);
        return;
      }
    } catch {
      outcome = 'UNREACHABLE';
    }
    const wait = retryAfterMs[attempt];
    if (wait === undefined) {
      unsent(logRecords.length, outcome);
      return;
    }
    await pause(wait);
  }
}

const unsent = (records: number, outcome: string) =>
  console.warn(JSON.stringify({ event: 'events.unsent', outcome, records }));

const pause = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

function encoded({ attributes, eventName }: LogRecord) {
  return {
    attributes: Object.entries(attributes).flatMap(([key, value]) =>
      value === null || value === undefined
        ? []
        : [{ key, value: encodedValue(value) }],
    ),
    ...(eventName ? { eventName } : {}),
    timeUnixNano: `${Date.now()}000000`,
  };
}

function encodedValue(value: Value) {
  if (typeof value === 'boolean') return { boolValue: value };
  if (typeof value === 'string') return { stringValue: value };
  return Number.isInteger(value)
    ? { intValue: String(value) }
    : { doubleValue: value };
}

/** The standard says which share was kept (0.01); our budgets count how many
 * the kept one stands for (100). */
export const sampleRate = (weight: number) =>
  weight > 1 ? 1 / weight : undefined;
