import { captureProductEvent } from '@seawatts/analytics/capture';

// Every inbound webhook delivery is one content-free `webhook_received`
// event: its source, its type, what we did with it and the status we
// answered (docs/agents/observability.md, third-party events). Deliveries
// that arrive by the hundred thousand (types we ignore, refused signatures)
// are kept 1 in `routineSampleRate`, carrying `sample_rate`, so one noisy
// provider can't use up PostHog's free allowance. Handled and failed ones are
// always kept.

export const routineSampleRate = 100;

export type WebhookHandling = 'handled' | 'ignored';
export type WebhookSource = 'stripe';

const typeShape = /^[a-z0-9_.]{1,64}$/;

export function webhookOutcome(status: number, handling: WebhookHandling) {
  if (status >= 500) return 'failed' as const;
  if (status >= 400) return 'refused' as const;
  return handling;
}

export function recordWebhook(
  input: {
    handling: WebhookHandling;
    source: WebhookSource;
    started: number;
    status: number;
    type?: string;
  },
  random: () => number = Math.random,
) {
  const outcome = webhookOutcome(input.status, input.handling);
  const rate =
    outcome === 'ignored' || outcome === 'refused' ? routineSampleRate : 1;
  if (rate > 1 && random() * rate >= 1) return;
  void captureProductEvent({
    event: 'webhook_received',
    properties: {
      duration_ms: Math.max(0, Math.round(performance.now() - input.started)),
      event_type:
        input.type && typeShape.test(input.type) ? input.type : 'other',
      outcome,
      sample_rate: rate,
      source: input.source,
      status: input.status,
    },
    surface: 'api',
  });
}
