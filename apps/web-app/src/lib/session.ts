import { createServerFn } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';

// Who is asking, for routing only: where to send them and whether a page
// exists for them. Pages read their data through oRPC, and every procedure
// checks the caller again. These are the app's only server functions
// (scripts/test/data-through-api.test.ts).

const readOnServer = createServerFn({ method: 'GET' }).handler(async () => {
  const { headers } = getRequest();
  const cookie = headers.get('cookie') ?? '';
  const sidebarOpen = /(?:^|;\s*)sidebar_state=true/.test(cookie);
  // No session cookie (production adds a `__Secure-` prefix) means no
  // session; skip the lookup.
  if (!/better-auth\.session_token=/.test(cookie))
    return { hasOrganization: false, sidebarOpen, signedIn: false };
  const { readSession } = await import('@seawatts/auth/session-reader');
  const session = await readSession(headers).catch(() => null);
  return {
    hasOrganization: !!session?.session?.activeOrganizationId,
    sidebarOpen,
    signedIn: !!session?.user,
  };
});

type AppSession = Awaited<ReturnType<typeof readOnServer>>;

let kept: { at: number; session: AppSession } | null = null;
const keepFor = 5 * 60_000;

/** Reads the session. In the browser this is a request. */
export async function readAppSession() {
  const session = await readOnServer();
  // The server answers many people: only a browser keeps the answer.
  if (typeof window !== 'undefined') kept = { at: Date.now(), session };
  return session;
}

/**
 * The session for moving between signed-in pages: a browser that was signed
 * in a few minutes ago does not ask again for every click. A person who is
 * signed out meanwhile is refused by the API, not by this. Signing out loads
 * the site fresh, which drops the answer.
 */
export const readKeptSession = async () =>
  kept?.session.signedIn && Date.now() - kept.at < keepFor
    ? kept.session
    : readAppSession();

/** Whether the Internal pages exist for this person. */
export const readIsOperator = createServerFn({ method: 'GET' }).handler(
  async () => {
    const [{ readSession }, { isOperator }] = await Promise.all([
      import('@seawatts/auth/session-reader'),
      import('@seawatts/api/operator/access'),
    ]);
    const session = await readSession(getRequest().headers).catch(() => null);
    try {
      return await isOperator(session?.user);
    } catch (error) {
      // An error's message travels to the browser with the page, and a
      // database error's holds the query: report it, send another.
      const { reportServerError } = await import('@seawatts/analytics/errors');
      await reportServerError(error, {
        area: 'page.access',
        code: 'OPERATOR_CHECK_FAILED',
      });
      throw new Error('Could not check access');
    }
  },
);
