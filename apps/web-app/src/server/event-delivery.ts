import 'server-only';
import type { DomainEvent } from '@seawatts/api/events/catalog';
import { start } from 'workflow/api';
import {
  eventHandlers,
  handlerNames,
  inlineHandlers,
} from '~/workflows/event-handlers';
import { eventWorkflow } from '~/workflows/events';

// How a published event leaves the request. Handlers that only sync a
// schedule run here first; the rest, and any of those that failed, go to
// one workflow run that carries the event and those handlers. An event left
// with nothing to do starts no workflow.
export async function deliverEvent(event: DomainEvent) {
  const inline: ReadonlySet<string> = inlineHandlers[event.name] ?? new Set();
  const rest: string[] = [];
  for (const handler of handlerNames(event.name)) {
    if (!inline.has(handler)) {
      rest.push(handler);
      continue;
    }
    const run = (
      eventHandlers[event.name] as Record<
        string,
        (event: DomainEvent) => Promise<unknown>
      >
    )[handler];
    try {
      await run?.(event);
    } catch (error) {
      // Not lost: the workflow runs it again with its own retries.
      console.warn(
        JSON.stringify({
          error: error instanceof Error ? error.name : 'unknown',
          event: 'domain_event.inline_failed',
          handler,
          name: event.name,
        }),
      );
      rest.push(handler);
    }
  }
  if (rest.length === 0) return;
  await start(eventWorkflow, [event, rest]);
}
