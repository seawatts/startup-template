import { reportServerError } from '@seawatts/analytics/errors';
import type { Later } from '@seawatts/api/http/later';

// Work after the answer (packages/api http/later.ts) on a long-running
// server: it runs at once, a failure is reported, and the server waits for
// what is still running before it stops.
export function afterAnswers() {
  const running = new Set<Promise<unknown>>();
  const later: Later = (task) => {
    const run = task()
      .catch((error: unknown) =>
        reportServerError(error, {
          area: 'server.later',
          code: 'LATER_FAILED',
          service: 'server',
        }),
      )
      .finally(() => running.delete(run));
    running.add(run);
  };
  const settled = () => Promise.allSettled([...running]);
  return { later, settled };
}
