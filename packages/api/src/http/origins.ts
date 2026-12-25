/**
 * The sites whose pages may send a write with someone's cookie: this
 * address, plus `APP_URL` when the pages are served from another one (the
 * web app in front of the API server). Comma-separated for several.
 */
export function trustedOrigins(request: Request, env = process.env) {
  const origins = new Set([new URL(request.url).origin]);
  for (const url of (env.APP_URL ?? '').split(','))
    if (URL.canParse(url.trim())) origins.add(new URL(url.trim()).origin);
  return origins;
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
