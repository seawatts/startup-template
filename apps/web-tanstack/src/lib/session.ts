import { createServerFn } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';

// Who is asking, for routing only (the Next app's proxy and the onboarding
// pages read the same). Pages read their data through oRPC.
export const readAppSession = createServerFn({ method: 'GET' }).handler(
  async () => {
    const { headers } = getRequest();
    const cookie = headers.get('cookie') ?? '';
    const sidebarOpen = /(?:^|;\s*)sidebar_state=true/.test(cookie);
    // No session cookie means no session; skip the lookup.
    if (!/better-auth\.session_token=/.test(cookie))
      return { hasOrganization: false, sidebarOpen, signedIn: false };
    const { readSession } = await import('@seawatts/auth/session-reader');
    const session = await readSession(headers).catch(() => null);
    return {
      hasOrganization: !!session?.session?.activeOrganizationId,
      sidebarOpen,
      signedIn: !!session?.user,
    };
  },
);
