import { createServerFn } from '@tanstack/react-start';
import { getRequestHeader } from '@tanstack/react-start/server';

const apiUrl = () =>
  globalThis.process?.env?.API_URL ?? 'http://localhost:3100';

// The signed-in check in front of /app, like the Next app's proxy: a
// request with no session cookie goes to sign-in without a lookup; one with
// a cookie asks the API server who it is. Also reads the sidebar cookie the
// Next layout reads.
export const readAppSession = createServerFn({ method: 'GET' }).handler(
  async () => {
    const cookie = getRequestHeader('cookie') ?? '';
    const sidebarOpen = /(?:^|;\s*)sidebar_state=true/.test(cookie);
    if (!/better-auth\.session_token=/.test(cookie))
      return { sidebarOpen, signedIn: false };
    const response = await fetch(`${apiUrl()}/api/auth/get-session`, {
      headers: { cookie },
    });
    const session = response.ok
      ? ((await response.json()) as { user?: unknown } | null)
      : null;
    return { sidebarOpen, signedIn: !!session?.user };
  },
);
