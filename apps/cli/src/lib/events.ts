import { randomUUID } from 'node:crypto';
import { debug } from '@seawatts/logger';
import { env } from '~/env';

// What the CLI says about its own use, to the app's address like the browser
// (docs/agents/observability.md): fixed names, enums and versions only. What
// a person does through it is already an event of the API.

const log = debug('seawatts:cli:events');

type EventName =
  | 'cli_failed'
  | 'cli_signed_in'
  | 'cli_signed_out'
  | 'cli_started';

/** One run of the CLI. */
const session = randomUUID();
const sending = new Set<Promise<void>>();

export function sendEvent(
  name: EventName,
  properties: Record<string, string | undefined> = {},
) {
  if (env.NEXT_PUBLIC_APP_ENV !== 'production') return;
  const sent = post(name, properties)
    .catch((error) => log('Event not sent', error))
    .finally(() => sending.delete(sent));
  sending.add(sent);
}

/** The error's class and code, never its message: that can hold a path or a
 * person's input. */
export function sendFailure(error: unknown, code?: string) {
  sendEvent('cli_failed', {
    code,
    type: error instanceof Error ? error.name : typeof error,
  });
}

/** Before the CLI ends: waits for what is on its way, briefly. */
export async function eventsSent() {
  await Promise.all(sending);
}

async function post(
  name: EventName,
  properties: Record<string, string | undefined>,
) {
  await fetch(new URL('/_seacloud/events', env.NEXT_PUBLIC_APP_URL), {
    body: JSON.stringify({
      events: [
        {
          id: randomUUID(),
          name,
          properties: { ...properties, surface: 'cli' },
        },
      ],
      session,
    }),
    headers: { 'content-type': 'application/json' },
    method: 'POST',
    signal: AbortSignal.timeout(2_000),
  });
}
