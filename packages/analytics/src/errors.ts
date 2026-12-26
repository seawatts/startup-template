import { release } from '@seawatts/utils/hosting';
import { waitUntil } from '@vercel/functions';
import { exceptionWeight } from './exception-budget';
import { canSendLogRecords, sampleRate, sendLogRecord } from './log-records';

// Server errors, sent as log records and content-free like product events
// (docs/agents/observability.md). Every report is also one `server.error`
// JSON line in the runtime log, so a log search for the area finds the
// moment. A flood is thinned per error group (exception-budget.ts); a sent
// error carries `sample_rate`, so the count still comes out right.

export type ServerErrorContext = {
  /** Where it broke, stable across releases: `rpc.links.create`, `cron.schedules`. */
  area: string;
  /** A short machine code: `TIMEOUT`, `WRITE_IN_READ`, `WORKFLOW_RUN_LOST`. */
  code?: string;
  /** Opaque ids only. */
  organizationId?: string | null;
  userId?: string | null;
  /** Which kind of server: web (the default), worker, api. */
  service?: string;
};

export type SentError = {
  fingerprint: string;
  message: string;
  organizationId?: string;
  properties: Record<string, boolean | number | string>;
  stack?: string;
  type: string;
  userId?: string;
  /** How many errors this one stands for. */
  weight: number;
};
type Sink = (sent: SentError) => void | Promise<void>;

let sink: Sink | null = null;
/** Tests only: see what would be sent, budget included. */
export function sendServerErrorsTo(next: Sink | null) {
  sink = next;
}

const shortCode = /^[A-Za-z0-9_.:-]{1,64}$/;
const safe = (value: string | undefined | null, fallback: string) =>
  value && shortCode.test(value) ? value : fallback;

function errorType(error: unknown) {
  if (error instanceof Error) return safe(error.name, 'Error');
  return typeof error;
}

const mostMessage = 300;
/** What went wrong without what a person typed: a database error ends with
 * the query's values, and other messages quote the input they refuse. */
function safeMessage(error: unknown) {
  if (!(error instanceof Error)) return 'Something that is no error was thrown';
  return (error.message.split(/\nparams:/)[0] ?? '')
    .replace(/"[^"]*"|'[^']*'|`[^`]*`|\S+@\S+/g, '…')
    .slice(0, mostMessage);
}

/** The frames only: a stack begins with the message. */
function safeStack(error: unknown) {
  if (!(error instanceof Error) || !error.stack) return undefined;
  const frames = error.stack
    .split('\n')
    .filter((line) => /^\s+at /.test(line))
    .slice(0, 30);
  return frames.length > 0 ? frames.join('\n') : undefined;
}

/** Report one server error: logged always, sent unless its group's budget
 * skips it. Never throws and never delays the response. */
export function reportServerError(
  error: unknown,
  context: ServerErrorContext,
  now = Date.now(),
): Promise<'sent' | 'skipped' | 'unconfigured' | 'failed'> {
  const service = safe(context.service, 'web');
  const area = safe(context.area, 'unknown');
  const code = safe(context.code, 'UNKNOWN');
  const type = errorType(error);
  const fingerprint = `${service}:${area}:${type}:${code}`;
  const message = safeMessage(error);
  console.error(
    JSON.stringify({
      area,
      code,
      event: 'server.error',
      message,
      service,
      type,
    }),
  );
  const done = (async () => {
    try {
      if (!sink && !canSendLogRecords()) return 'unconfigured' as const;
      const weight = exceptionWeight(fingerprint, now);
      if (weight === 0) return 'skipped' as const;
      const stack = safeStack(error);
      const commit = release();
      const sent: SentError = {
        fingerprint,
        message,
        properties: {
          area,
          code,
          service,
          ...(commit ? { release: commit } : {}),
        },
        type,
        weight,
        ...(context.organizationId
          ? { organizationId: context.organizationId }
          : {}),
        ...(stack ? { stack } : {}),
        ...(context.userId ? { userId: context.userId } : {}),
      };
      if (sink) await sink(sent);
      else
        await sendLogRecord({
          attributes: {
            ...sent.properties,
            'error.fingerprint': fingerprint,
            'exception.message': sent.message,
            'exception.stacktrace': sent.stack,
            'exception.type': type,
            'log.record.uid': crypto.randomUUID(),
            'organization.id': sent.organizationId,
            sample_rate: sampleRate(weight),
            'user.id': sent.userId,
          },
        });
      return 'sent' as const;
    } catch {
      return 'failed' as const;
    }
  })();
  waitUntil(done);
  return done;
}
