import { ORPCError } from '@orpc/server';
import { z } from 'zod';
import { protectedProcedure } from '../orpc';
import {
  type Addresses,
  allowRequest,
  appRequest,
  readRequest,
} from '../services/connected-apps';

// The consent page's two calls (apps/web-app /app/connect): what an AI
// app is asking for, and the person's yes. Signed-in only, never by API key
// (session-only.ts): a key must not let in another app.

/** Where people reach this app, as the browser that asks says it. */
function addressesFrom(headers: Headers, env = process.env): Addresses {
  const configured = (env.APP_URL ?? '').split(',')[0]?.trim();
  if (configured && URL.canParse(configured))
    return { issuer: new URL(configured).origin };
  const host = headers.get('x-forwarded-host') ?? headers.get('host') ?? '';
  const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
  const proto =
    headers.get('x-forwarded-proto')?.split(',')[0] ??
    (local ? 'http' : 'https');
  return { issuer: `${proto}://${host}` };
}

const startAgain = () =>
  new ORPCError('BAD_REQUEST', {
    message:
      "This app's request is missing something or has expired. Start again in the app.",
  });

export const connectedAppsRouter = {
  allow: protectedProcedure
    .input(appRequest)
    .output(z.object({ redirectTo: z.string() }))
    .handler(async ({ context: ctx, input }) => {
      if (!ctx.auth.orgId || !ctx.auth.userId)
        throw new ORPCError('BAD_REQUEST', {
          message: 'Choose an organization first.',
        });
      const redirectTo = await allowRequest(
        addressesFrom(ctx.headers),
        { organizationId: ctx.auth.orgId, userId: ctx.auth.userId },
        input,
      );
      if (!redirectTo) throw startAgain();
      return { redirectTo };
    }),
  read: protectedProcedure
    .route({ method: 'GET' })
    .input(appRequest)
    .output(
      z.object({ backTo: z.string(), name: z.string(), refuseTo: z.string() }),
    )
    .handler(({ context: ctx, input }) => {
      const read = readRequest(addressesFrom(ctx.headers), input);
      if (!read) throw startAgain();
      return read;
    }),
};
