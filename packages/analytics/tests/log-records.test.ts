import { afterEach, expect, spyOn, test } from 'bun:test';
import { captureProductEvent } from '../src/capture';
import { reportServerError } from '../src/errors';
import { sendLogRecord } from '../src/log-records';

// What really leaves the server, against a receiver that answers like
// OpenTelemetry's.

type Attribute = { key: string; value: Record<string, unknown> };
type Received = { attributes: Attribute[]; eventName?: string };
const setting = 'OTEL_EXPORTER_OTLP_LOGS_ENDPOINT';
const given = process.env[setting];
const requests: Received[][] = [];
let answers: number[] = [];
const receiver = Bun.serve({
  async fetch(request) {
    const body = (await request.json()) as {
      resourceLogs: { scopeLogs: { logRecords: Received[] }[] }[];
    };
    requests.push(body.resourceLogs[0]?.scopeLogs[0]?.logRecords ?? []);
    return Response.json({}, { status: answers.shift() ?? 200 });
  },
  port: 0,
});
receiver.unref();

const configure = () => {
  process.env[setting] = `${receiver.url}v1/logs`;
};
afterEach(() => {
  requests.length = 0;
  answers = [];
  if (given === undefined) delete process.env[setting];
  else process.env[setting] = given;
});
const attribute = (record: Received | undefined, name: string) =>
  record?.attributes.find(({ key }) => key === name)?.value;

test('without an address nothing is sent', async () => {
  delete process.env[setting];
  await captureProductEvent({ event: 'link_deleted', surface: 'web' });
  expect(requests).toEqual([]);
});

test('events of one moment go in one request, with their ids', async () => {
  configure();
  await Promise.all([
    captureProductEvent({
      event: 'link_created',
      organizationId: 'org_1',
      properties: { custom_code: true },
      surface: 'api',
      userId: 'user_1',
    }),
    captureProductEvent({
      dedupeKey: 'evt_1',
      event: 'webhook_received',
      properties: { sample_rate: 100, status: 200 },
      surface: 'web',
    }),
  ]);
  expect(requests).toHaveLength(1);
  const [created, webhook] = requests[0] ?? [];
  expect(created?.eventName).toBe('link_created');
  expect(attribute(created, 'user.id')).toEqual({ stringValue: 'user_1' });
  expect(attribute(created, 'organization.id')).toEqual({
    stringValue: 'org_1',
  });
  expect(attribute(created, 'custom_code')).toEqual({ boolValue: true });
  expect(attribute(created, 'sample_rate')).toBeUndefined();
  // One kept of a hundred is a share of 0.01 to the receiver.
  expect(attribute(webhook, 'sample_rate')).toEqual({ doubleValue: 0.01 });
  expect(attribute(webhook, 'status')).toEqual({ intValue: '200' });
  expect(attribute(webhook, 'user.id')).toBeUndefined();
});

test('an error is sent as an error, under its group', async () => {
  configure();
  const log = spyOn(console, 'error').mockImplementation(() => {});
  try {
    expect(
      await reportServerError(new RangeError('too far'), {
        area: 'cron.digest',
        code: 'TIMEOUT',
        organizationId: 'org_1',
      }),
    ).toBe('sent');
  } finally {
    log.mockRestore();
  }
  const [error] = requests[0] ?? [];
  expect(error?.eventName).toBeUndefined();
  expect(attribute(error, 'error.fingerprint')).toEqual({
    stringValue: 'web:cron.digest:RangeError:TIMEOUT',
  });
  expect(attribute(error, 'exception.type')).toEqual({
    stringValue: 'RangeError',
  });
});

test('a busy receiver gets the batch again, a refusal is given up', async () => {
  configure();
  answers = [503];
  await sendLogRecord({ attributes: {}, eventName: 'again' });
  expect(requests).toHaveLength(2);
  requests.length = 0;
  answers = [400];
  const warn = spyOn(console, 'warn').mockImplementation(() => {});
  try {
    await sendLogRecord({ attributes: {}, eventName: 'refused' });
    expect(warn).toHaveBeenCalledTimes(1);
  } finally {
    warn.mockRestore();
  }
  expect(requests).toHaveLength(1);
});
