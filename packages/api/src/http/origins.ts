import { publicOrigins } from '@seawatts/utils/hosting';

/**
 * The sites whose pages may send a write with someone's cookie: this
 * address, plus the app's own public ones (hosting.ts).
 */
export function trustedOrigins(request: Request, env = process.env) {
  return new Set([new URL(request.url).origin, ...publicOrigins(env)]);
}

/**
 * A write from another site's page is refused. Clients with no Origin
 * header (the CLI, the mobile app) are not browsers and carry no ambient
 * cookie.
 */
export function fromOtherSite(request: Request, env = process.env) {
  const origin = request.headers.get('origin');
  return (
    request.method !== 'GET' &&
    request.method !== 'HEAD' &&
    origin !== null &&
    !trustedOrigins(request, env).has(origin)
  );
}
