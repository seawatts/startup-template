// node:crypto: HMAC, SHA-256 and a constant-time compare that also run on
// Node, where the web app may roll back to; Web Crypto's are async-only.
import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import { ApiKeys } from '@seawatts/db/schema/api-keys';
import { OAuthCodes, OAuthTokens } from '@seawatts/db/schema/oauth';
import { tenantOf } from '@seawatts/db/tenant-lookup';
import { inTenant } from '@seawatts/db/transaction';
import { and, eq, isNull, lte } from 'drizzle-orm';
import { z } from 'zod';
import type { ApiKeyPrincipal } from '../api-key-context';

// AI apps that people connect, such as Claude and ChatGPT: OAuth 2.1 for
// public clients, with PKCE, after Mainsail's connected apps. An app
// registers itself (a signed client id, so strangers write nothing here),
// sends the person to our consent page, and swaps their yes for tokens. A
// connection is an API key of the person who allowed it, in the
// organization they chose, so it can do exactly what a key can and is
// revoked like one. docs/agents/interfaces.md.

const minute = 60 * 1000;
const codeLasts = 5 * minute;
const accessLasts = 60 * minute;
const refreshLasts = 30 * 24 * 60 * minute;
/** An app whose answer got lost may ask with the same refresh token again. */
const grace = minute;

export const accessTokenPrefix = 'sto_';
const refreshTokenPrefix = 'str_';

/** Why an app was turned down, in OAuth's own words (RFC 6749, 5.2). */
export class AppRefused extends Error {
  constructor(
    readonly code:
      | 'invalid_client'
      | 'invalid_client_metadata'
      | 'invalid_grant'
      | 'invalid_redirect_uri'
      | 'invalid_request'
      | 'invalid_target'
      | 'unsupported_grant_type',
  ) {
    super(code);
  }
}

/** The authorization request as the app sent it to the consent page. */
export const appRequest = z.object({
  client_id: z.string().max(4000),
  code_challenge: z.string().max(200).optional(),
  code_challenge_method: z.string().max(20).optional(),
  redirect_uri: z.string().max(2000),
  resource: z.string().max(2000).optional(),
  response_type: z.string().max(20),
  scope: z.string().max(500).optional(),
  state: z.string().max(2000).optional(),
});
export type AppRequest = z.infer<typeof appRequest>;

export type TokenPair = {
  access_token: string;
  expires_in: number;
  refresh_token: string;
  token_type: 'Bearer';
};

/** Where this server is reached and what it calls itself. */
export type Addresses = { issuer: string };
export const mcpResource = ({ issuer }: Addresses) => `${issuer}/api/mcp`;

const hash = (secret: string) =>
  createHash('sha256').update(secret).digest('hex');
const newSecret = (prefix: string) =>
  `${prefix}${randomBytes(32).toString('base64url')}`;

const signingKey = () => {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error('BETTER_AUTH_SECRET is not set');
  return createHmac('sha256', secret).update('connected app clients').digest();
};
const sign = (text: string) =>
  createHmac('sha256', signingKey()).update(text).digest('base64url');

const client = z.object({ n: z.string(), r: z.array(z.string()).min(1) });

/** An app's own name on one short line: it says it itself. */
const oneLine = (name: string) =>
  Array.from(
    name
      .replace(/[\p{Cc}\p{Cf}]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
  )
    .slice(0, 60)
    .join('') || 'An AI app';

const loopback = new Set(['localhost', '127.0.0.1', '[::1]']);

/** HTTPS, or a program on the person's own computer; never another scheme. */
function redirectable(text: string): URL | null {
  if (!URL.canParse(text)) return null;
  const url = new URL(text);
  const safe =
    url.protocol === 'https:' ||
    (url.protocol === 'http:' && loopback.has(url.hostname));
  return safe && !url.hash && !url.username && !url.password ? url : null;
}

/** The same place; a program on this computer picks a new port each time. */
function samePlace(registered: string, asked: string) {
  if (registered === asked) return true;
  const [a, b] = [redirectable(registered), redirectable(asked)];
  if (!a || !b || a.protocol !== 'http:') return false;
  b.port = a.port;
  return a.href === b.href;
}

function clientOf(id: string) {
  const [says = '', signature = '', ...more] = id.split('.');
  const [given, right] = [signature, sign(says)].map((s) => Buffer.from(s)) as [
    Buffer,
    Buffer,
  ];
  if (
    more.length ||
    given.length !== right.length ||
    !timingSafeEqual(given, right)
  )
    return null;
  try {
    return client.parse(
      JSON.parse(Buffer.from(says, 'base64url').toString('utf8')),
    );
  } catch {
    return null;
  }
}

/** A token is for our MCP address only; an app that names none means it. */
const isOurs = (addresses: Addresses, resource?: string) =>
  !resource || resource.replace(/\/+$/, '') === mcpResource(addresses);

function goTo(
  addresses: Addresses,
  request: AppRequest,
  answer: Record<string, string>,
) {
  const url = new URL(request.redirect_uri);
  for (const [name, value] of Object.entries(answer))
    url.searchParams.set(name, value);
  if (request.state !== undefined) url.searchParams.set('state', request.state);
  // So an app that talks to several servers can't mix them up (RFC 9207).
  url.searchParams.set('iss', addresses.issuer);
  return url.href;
}

/**
 * Dynamic client registration (RFC 7591): an id that says itself who the
 * app is and where it may be sent, signed, so nothing is stored.
 */
export function registerClient(name: string, redirects: string[]) {
  if (
    !redirects.length ||
    redirects.length > 10 ||
    !redirects.every(redirectable)
  )
    throw new AppRefused('invalid_redirect_uri');
  const says = Buffer.from(
    JSON.stringify({ n: oneLine(name), r: redirects }),
  ).toString('base64url');
  if (says.length > 3000) throw new AppRefused('invalid_client_metadata');
  return { client_id: `${says}.${sign(says)}`, client_name: oneLine(name) };
}

/**
 * What an app's authorization request says, once it holds up: the app's
 * name and where it sends the person back, for the consent page. Null when
 * it doesn't, and the page tells the person to start again in the app.
 */
export function readRequest(addresses: Addresses, request: AppRequest) {
  const known = clientOf(request.client_id);
  if (!known?.r.some((uri) => samePlace(uri, request.redirect_uri)))
    return null;
  if (
    request.response_type !== 'code' ||
    request.code_challenge_method !== 'S256' ||
    !/^[\w-]{43}$/.test(request.code_challenge ?? '') ||
    !isOurs(addresses, request.resource)
  )
    return null;
  return {
    backTo: new URL(request.redirect_uri).host,
    name: known.n,
    refuseTo: goTo(addresses, request, { error: 'access_denied' }),
  };
}

/** The person said yes: a code for the app, and where to send the browser. */
export async function allowRequest(
  addresses: Addresses,
  who: { organizationId: string; userId: string },
  request: AppRequest,
  now = new Date(),
) {
  const read = readRequest(addresses, request);
  if (!read) return null;
  const code = newSecret('sac_');
  await inTenant(who.organizationId, async (tx) => {
    await tx
      .delete(OAuthCodes)
      .where(
        and(
          eq(OAuthCodes.organizationId, who.organizationId),
          lte(OAuthCodes.expiresAt, now),
        ),
      );
    await tx.insert(OAuthCodes).values({
      challenge: request.code_challenge ?? '',
      clientHash: hash(request.client_id),
      clientName: read.name,
      codeHash: hash(code),
      expiresAt: new Date(now.getTime() + codeLasts),
      organizationId: who.organizationId,
      redirectUri: request.redirect_uri,
      userId: who.userId,
    });
  });
  return goTo(addresses, request, { code });
}

async function newPair(
  tx: Parameters<Parameters<typeof inTenant>[1]>[0],
  organizationId: string,
  apiKeyId: string,
  clientHash: string,
  now: Date,
): Promise<TokenPair> {
  const [access, refresh] = [
    newSecret(accessTokenPrefix),
    newSecret(refreshTokenPrefix),
  ];
  await tx
    .delete(OAuthTokens)
    .where(
      and(
        eq(OAuthTokens.organizationId, organizationId),
        eq(OAuthTokens.apiKeyId, apiKeyId),
        lte(OAuthTokens.expiresAt, now),
      ),
    );
  await tx.insert(OAuthTokens).values([
    {
      apiKeyId,
      clientHash,
      expiresAt: new Date(now.getTime() + accessLasts),
      organizationId,
      refresh: false,
      tokenHash: hash(access),
    },
    {
      apiKeyId,
      clientHash,
      expiresAt: new Date(now.getTime() + refreshLasts),
      organizationId,
      refresh: true,
      tokenHash: hash(refresh),
    },
  ]);
  return {
    access_token: access,
    expires_in: accessLasts / 1000,
    refresh_token: refresh,
    token_type: 'Bearer',
  };
}

/** Swaps a code for tokens and a new connection. A code works once. */
export async function exchangeCode(
  addresses: Addresses,
  asked: {
    client: string;
    code: string;
    redirect: string;
    resource?: string;
    verifier: string;
  },
  now = new Date(),
): Promise<{ apiKeyId: string; organizationId: string; tokens: TokenPair }> {
  const codeHash = hash(asked.code);
  const organizationId = await tenantOf('oauth_code', codeHash);
  if (!organizationId) throw new AppRefused('invalid_grant');
  if (!isOurs(addresses, asked.resource))
    throw new AppRefused('invalid_target');
  const proof = createHash('sha256').update(asked.verifier).digest('base64url');
  const result = await inTenant(organizationId, async (tx) => {
    const [allowed] = await tx
      .delete(OAuthCodes)
      .where(
        and(
          eq(OAuthCodes.organizationId, organizationId),
          eq(OAuthCodes.codeHash, codeHash),
        ),
      )
      .returning();
    if (
      !allowed ||
      allowed.expiresAt <= now ||
      allowed.challenge !== proof ||
      allowed.clientHash !== hash(asked.client) ||
      allowed.redirectUri !== asked.redirect
    )
      return null;
    const [key] = await tx
      .insert(ApiKeys)
      .values({
        name: `${allowed.clientName} (connected app)`,
        organizationId,
        userId: allowed.userId,
      })
      .returning({ id: ApiKeys.id });
    if (!key) return null;
    return {
      apiKeyId: key.id,
      organizationId,
      tokens: await newPair(
        tx,
        organizationId,
        key.id,
        allowed.clientHash,
        now,
      ),
    };
  });
  if (!result) throw new AppRefused('invalid_grant');
  return result;
}

/**
 * A new pair for a refresh token, which is then spent. One that comes back
 * after the grace minute was copied by someone, so the connection ends.
 */
export async function renewTokens(
  asked: { client: string; refresh: string },
  now = new Date(),
): Promise<TokenPair> {
  const tokenHash = hash(asked.refresh);
  const organizationId = await tenantOf('oauth_token', tokenHash);
  if (!organizationId) throw new AppRefused('invalid_grant');
  const pair = await inTenant(organizationId, async (tx) => {
    const [held] = await tx
      .select()
      .from(OAuthTokens)
      .where(
        and(
          eq(OAuthTokens.organizationId, organizationId),
          eq(OAuthTokens.tokenHash, tokenHash),
        ),
      )
      .limit(1);
    if (
      !held?.refresh ||
      held.expiresAt <= now ||
      held.clientHash !== hash(asked.client)
    )
      return null;
    const [key] = await tx
      .select({ id: ApiKeys.id })
      .from(ApiKeys)
      .where(
        and(
          eq(ApiKeys.organizationId, organizationId),
          eq(ApiKeys.id, held.apiKeyId),
          eq(ApiKeys.isActive, true),
        ),
      )
      .limit(1);
    if (!key) return null;
    if (held.spentAt && now.getTime() - held.spentAt.getTime() > grace) {
      await endConnection(tx, organizationId, held.apiKeyId);
      return null;
    }
    await tx
      .update(OAuthTokens)
      .set({ spentAt: now })
      .where(
        and(
          eq(OAuthTokens.organizationId, organizationId),
          eq(OAuthTokens.tokenHash, tokenHash),
          isNull(OAuthTokens.spentAt),
        ),
      );
    return newPair(tx, organizationId, held.apiKeyId, held.clientHash, now);
  });
  if (!pair) throw new AppRefused('invalid_grant');
  return pair;
}

async function endConnection(
  tx: Parameters<Parameters<typeof inTenant>[1]>[0],
  organizationId: string,
  apiKeyId: string,
) {
  await tx
    .update(ApiKeys)
    .set({ isActive: false })
    .where(
      and(eq(ApiKeys.organizationId, organizationId), eq(ApiKeys.id, apiKeyId)),
    );
  await tx
    .delete(OAuthTokens)
    .where(
      and(
        eq(OAuthTokens.organizationId, organizationId),
        eq(OAuthTokens.apiKeyId, apiKeyId),
      ),
    );
}

/** The connection behind an access token, as the API key it acts as. */
export async function principalOfAccessToken(
  token: string,
  now = new Date(),
): Promise<ApiKeyPrincipal | null> {
  const tokenHash = hash(token);
  const organizationId = await tenantOf('oauth_token', tokenHash);
  if (!organizationId) return null;
  const [row] = await inTenant(organizationId, (tx) =>
    tx
      .select({
        apiKeyId: ApiKeys.id,
        expiresAt: OAuthTokens.expiresAt,
        isActive: ApiKeys.isActive,
        refresh: OAuthTokens.refresh,
        userId: ApiKeys.userId,
      })
      .from(OAuthTokens)
      .innerJoin(ApiKeys, eq(ApiKeys.id, OAuthTokens.apiKeyId))
      .where(
        and(
          eq(OAuthTokens.organizationId, organizationId),
          eq(OAuthTokens.tokenHash, tokenHash),
        ),
      )
      .limit(1),
  );
  if (!row || row.refresh || !row.isActive || row.expiresAt <= now) return null;
  return { apiKeyId: row.apiKeyId, orgId: organizationId, userId: row.userId };
}

/**
 * Token revocation (RFC 7009): either token ends the whole connection. An
 * unknown token is not an error.
 */
export async function revokeToken(token: string) {
  const tokenHash = hash(token);
  const organizationId = await tenantOf('oauth_token', tokenHash);
  if (!organizationId) return;
  await inTenant(organizationId, async (tx) => {
    const [held] = await tx
      .select({ apiKeyId: OAuthTokens.apiKeyId })
      .from(OAuthTokens)
      .where(
        and(
          eq(OAuthTokens.organizationId, organizationId),
          eq(OAuthTokens.tokenHash, tokenHash),
        ),
      )
      .limit(1);
    if (held) await endConnection(tx, organizationId, held.apiKeyId);
  });
}
