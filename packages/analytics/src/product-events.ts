// The catalog of product events: what a person or an API key did, by name,
// with the only properties each may carry. Properties are opaque ids, enums,
// counts and booleans. Never content, names, emails or free text: the
// catalog drops any property not listed here and any value that is not a
// boolean, a number or a short identifier-like string.
//
// Names are `object_verbed`, in the past tense, and stay stable: dashboards
// are built on them.
export const productEvents = {
  api_key_created: ['has_expiry'],
  api_key_deleted: [],
  api_key_updated: ['expiry_changed', 'active'],
  // Browser-only moments (captureBrowserEvent).
  api_key_visibility_toggled: ['visible'],
  billing_cycle_changed: ['cycle'],
  billing_portal_opened: [],
  checkout_started: [],
  cli_login_finished: ['editor'],
  cli_login_started: [],
  cli_organization_selected: [],
  // AI apps connected over OAuth (packages/api services/connected-apps.ts).
  connected_app_allowed: [],
  connected_app_connected: [],
  connected_app_disconnected: ['reason'],
  connected_app_token_refused: ['grant_type', 'error'],
  // A button or link that names itself (MetricButton, MetricLink).
  control_clicked: ['control', 'location'],
  // One per email the app tried to send.
  email_sent: ['kind', 'ok'],
  invitation_accepted: [],
  invitation_revoked: [],
  link_created: ['custom_code'],
  link_deleted: [],
  link_updated: ['active'],
  member_invited: ['role'],
  member_removed: [],
  member_role_changed: ['role'],
  organization_created: [],
  organization_deleted: [],
  organization_left: [],
  organization_renamed: [],
  // One per page a person sees, also when no request was needed for it.
  page_viewed: [],
  // One per API procedure call: where server time and database work go.
  // `waited_ms` is the longest any of its transactions waited to start.
  procedure_timed: [
    'path',
    'ms',
    'statements',
    'transactions',
    'waited_ms',
    'ok',
  ],
  // A screen gave way to the error page. The digest is in the server's log.
  screen_failed: ['type', 'digest'],
  signed_out: [],
  subscription_canceled: [],
  subscription_reactivated: [],
  // One per inbound webhook delivery, ignored and refused ones included, so
  // a provider that starts or stops sending something shows. Routine and
  // refused deliveries are kept 1 in 100 and carry `sample_rate`.
  webhook_received: [
    'source',
    'event_type',
    'outcome',
    'status',
    'duration_ms',
    'sample_rate',
  ],
} as const satisfies Record<string, readonly string[]>;

export type ProductEventName = keyof typeof productEvents;
export type ProductEventProperties<Name extends ProductEventName> = Partial<
  Record<(typeof productEvents)[Name][number], boolean | number | string>
>;

/** Where the action came from. */
export type ProductSurface = 'web' | 'api' | 'workflow';

const identifierLike = /^[a-z0-9_.:-]{1,64}$/i;

/** Only the allowlisted properties, and only safe kinds of value. */
export function productEventProperties(
  event: ProductEventName,
  properties: Record<string, unknown> = {},
) {
  const allowed: readonly string[] = productEvents[event];
  const kept: Record<string, boolean | number | string> = {};
  for (const [name, value] of Object.entries(properties)) {
    if (!allowed.includes(name)) continue;
    if (typeof value === 'boolean' || typeof value === 'number')
      kept[name] = value;
    else if (typeof value === 'string' && identifierLike.test(value))
      kept[name] = value;
  }
  return kept;
}
