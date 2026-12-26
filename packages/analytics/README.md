# @seawatts/analytics

Product events and errors, sent to the host the app runs on as OpenTelemetry log records. No key, no account and no script from elsewhere.

| File | What it does |
| --- | --- |
| `product-events.ts` | The catalog: every event's name and the only properties it may carry |
| `capture.ts` | `captureProductEvent`, for servers |
| `errors.ts` | `reportServerError`: one log line and one sent error, without what a person typed |
| `log-records.ts` | Sends both in batches to `OTEL_EXPORTER_OTLP_LOGS_ENDPOINT`; does nothing without it |
| `browser-event.ts` | `captureBrowserEvent`, for moments only the page knows |
| `components/` | `MetricLink` and `MetricButton`: a link and a button that record a click |
| `event-budget.ts`, `exception-budget.ts` | Thin a flood, and say how many a kept one stands for |

```tsx
import { MetricLink } from '@seawatts/analytics/components/metric-link';

<MetricLink href="/pricing" location="usage_card" metric="usage_card_upgrade_clicked">
  Upgrade
</MetricLink>;
```

The rules are in `docs/agents/observability.md` and `docs/agents/analytics-internal.md`.
