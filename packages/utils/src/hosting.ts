// Where this process runs. Vercel and seacloud each say so in variables of
// their own; nothing outside this file reads those to find out.

type Env = Record<string, string | undefined>;

/**
 * `next build` loads every route to look at it. A build has no settings, so
 * the env modules hand out stand-ins then; a server never sees one.
 */
export const building = (env: Env = process.env) =>
  env.NEXT_PHASE === 'phase-production-build';

/** Real people use this server: not a preview, a laptop or a test. */
export const inProduction = (env: Env = process.env) =>
  env.VERCEL_ENV === 'production' || Boolean(env.SEACLOUD_COMMIT);

/** The commit this server was built from, short. */
export const release = (env: Env = process.env) =>
  (env.VERCEL_GIT_COMMIT_SHA || env.SEACLOUD_COMMIT)?.slice(0, 12);

/**
 * The addresses people reach the app at. Behind a proxy a request's own URL
 * can name the server's inside address (`http://0.0.0.0:3000` on seacloud),
 * so these come from the settings: `APP_URL` (comma-separated) when the pages
 * are served from another address than the API, then `BETTER_AUTH_URL`.
 */
export function publicOrigins(env: Env = process.env) {
  const origins = new Set<string>();
  for (const url of [...(env.APP_URL ?? '').split(','), env.BETTER_AUTH_URL])
    if (url && URL.canParse(url.trim()))
      origins.add(new URL(url.trim()).origin);
  return [...origins];
}
