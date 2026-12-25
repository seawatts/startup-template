import { waitUntil } from '@vercel/functions';
import { exceptionWeight } from './exception-budget';

// Server errors to PostHog error tracking, content-free like product events
// (docs/agents/observability.md). Every report is also one `server.error`
// JSON line in the runtime log, so a log search for the area finds the
// moment. A flood is thinned per error group (exception-budget.ts); a sent
// exception carries `sample_rate`, so count exceptions by summing it.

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
  distinctId: string;
  error: unknown;
  properties: Record<string, boolean | number | string>;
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
  console.error(
    JSON.stringify({ area, code, event: 'server.error', service, type }),
  );
  const done = (async () => {
    try {
      if (!sink && (!process.env.POSTHOG_KEY || !process.env.POSTHOG_HOST))
        return 'unconfigured' as const;
      const weight = exceptionWeight(fingerprint, now);
      if (weight === 0) return 'skipped' as const;
      const sent: SentError = {
        distinctId:
          context.userId ??
          (context.organizationId ? `org:${context.organizationId}` : 'server'),
        error,
        properties: {
          $exception_fingerprint: fingerprint,
          area,
          code,
          sample_rate: weight,
          service,
          ...(context.userId ? {} : { $process_person_profile: false }),
          ...(process.env.VERCEL_GIT_COMMIT_SHA
            ? { release: process.env.VERCEL_GIT_COMMIT_SHA.slice(0, 12) }
            : {}),
        },
      };
      if (sink) await sink(sent);
      else {
        // Loaded on first use: most requests report nothing.
        const { posthog } = await import('./posthog/server');
        await posthog.captureExceptionImmediate(
          error,
          sent.distinctId,
          sent.properties,
        );
      }
      return 'sent' as const;
    } catch {
      return 'failed' as const;
    }
  })();
  waitUntil(done);
  return done;
}
