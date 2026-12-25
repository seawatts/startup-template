import { captureProductEvent } from '@seawatts/analytics/capture';
import {
  type Addresses,
  AppRefused,
  exchangeCode,
  mcpResource,
  registerClient,
  renewTokens,
  revokeToken,
} from '../services/connected-apps';
import type { Later } from './later';

// OAuth for AI apps that connect to /api/mcp (services/connected-apps.ts):
// the discovery documents, dynamic registration, the token endpoint and
// revocation. The consent page is the web app's /app/connect. Same
// handlers on every host.

export const oauthPaths = {
  authorizationServer: '/.well-known/oauth-authorization-server',
  protectedResource: '/.well-known/oauth-protected-resource',
  register: '/api/oauth/register',
  revoke: '/api/oauth/revoke',
  token: '/api/oauth/token',
} as const;

/**
 * The address people and apps use: APP_URL's first entry when the pages
 * sit in front of the API server, otherwise the request's own.
 */
export function addressesOf(request: Request, env = process.env): Addresses {
  const configured = (env.APP_URL ?? '').split(',')[0]?.trim();
  const issuer =
    configured && URL.canParse(configured)
      ? new URL(configured).origin
      : new URL(request.url).origin;
  return { issuer };
}

/** No cookies are involved, so any page or app may ask. */
const open = {
  'Access-Control-Allow-Headers':
    'authorization, content-type, mcp-protocol-version',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Origin': '*',
  'Cache-Control': 'no-store',
};
const json = (body: unknown, status = 200) =>
  Response.json(body, { headers: open, status });
const refused = (error: string, status = 400) => json({ error }, status);

/** Where the MCP 401 points an app (RFC 9728). */
export const resourceMetadataUrl = (addresses: Addresses) =>
  `${addresses.issuer}${oauthPaths.protectedResource}`;

export function handleProtectedResource(request: Request) {
  if (request.method === 'OPTIONS')
    return new Response(null, { headers: open });
  const addresses = addressesOf(request);
  return json({
    authorization_servers: [addresses.issuer],
    bearer_methods_supported: ['header'],
    resource: mcpResource(addresses),
  });
}

export function handleAuthorizationServer(request: Request) {
  if (request.method === 'OPTIONS')
    return new Response(null, { headers: open });
  const { issuer } = addressesOf(request);
  return json({
    authorization_endpoint: `${issuer}/app/connect`,
    authorization_response_iss_parameter_supported: true,
    code_challenge_methods_supported: ['S256'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    issuer,
    registration_endpoint: `${issuer}${oauthPaths.register}`,
    response_types_supported: ['code'],
    revocation_endpoint: `${issuer}${oauthPaths.revoke}`,
    token_endpoint: `${issuer}${oauthPaths.token}`,
    token_endpoint_auth_methods_supported: ['none'],
  });
}

async function formOf(request: Request): Promise<Record<string, string>> {
  const type = request.headers.get('content-type') ?? '';
  try {
    if (type.includes('application/json')) {
      const body = (await request.json()) as Record<string, unknown>;
      return Object.fromEntries(
        Object.entries(body).filter(([, value]) => typeof value === 'string'),
      ) as Record<string, string>;
    }
    return Object.fromEntries(new URLSearchParams(await request.text()));
  } catch {
    return {};
  }
}

export async function handleRegister(request: Request) {
  if (request.method === 'OPTIONS')
    return new Response(null, { headers: open });
  if (request.method !== 'POST') return refused('invalid_request', 405);
  let body: { client_name?: unknown; redirect_uris?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return refused('invalid_client_metadata');
  }
  const redirects = Array.isArray(body.redirect_uris)
    ? body.redirect_uris.filter((uri): uri is string => typeof uri === 'string')
    : [];
  try {
    const registered = registerClient(
      typeof body.client_name === 'string' ? body.client_name : '',
      redirects,
    );
    return json(
      {
        ...registered,
        grant_types: ['authorization_code', 'refresh_token'],
        redirect_uris: redirects,
        response_types: ['code'],
        token_endpoint_auth_method: 'none',
      },
      201,
    );
  } catch (error) {
    if (error instanceof AppRefused) return refused(error.code);
    throw error;
  }
}

export async function handleToken(request: Request, options: { later: Later }) {
  if (request.method === 'OPTIONS')
    return new Response(null, { headers: open });
  if (request.method !== 'POST') return refused('invalid_request', 405);
  const form = await formOf(request);
  const grant = form.grant_type;
  const refuse = (error: string) => {
    options.later(() =>
      captureProductEvent({
        event: 'connected_app_token_refused',
        properties: {
          error,
          grant_type:
            grant === 'authorization_code' || grant === 'refresh_token'
              ? grant
              : 'other',
        },
        surface: 'api',
      }),
    );
    return refused(error);
  };
  try {
    if (grant === 'authorization_code') {
      if (
        !form.code ||
        !form.code_verifier ||
        !form.client_id ||
        !form.redirect_uri
      )
        return refuse('invalid_request');
      const connected = await exchangeCode(addressesOf(request), {
        client: form.client_id,
        code: form.code,
        redirect: form.redirect_uri,
        resource: form.resource,
        verifier: form.code_verifier,
      });
      options.later(() =>
        captureProductEvent({
          dedupeKey: `connected_app_connected:${connected.apiKeyId}`,
          event: 'connected_app_connected',
          organizationId: connected.organizationId,
          surface: 'api',
        }),
      );
      return json(connected.tokens);
    }
    if (grant === 'refresh_token') {
      if (!form.refresh_token || !form.client_id)
        return refuse('invalid_request');
      return json(
        await renewTokens({
          client: form.client_id,
          refresh: form.refresh_token,
        }),
      );
    }
    return refuse('unsupported_grant_type');
  } catch (error) {
    if (error instanceof AppRefused) return refuse(error.code);
    throw error;
  }
}

export async function handleRevoke(
  request: Request,
  options: { later: Later },
) {
  if (request.method === 'OPTIONS')
    return new Response(null, { headers: open });
  if (request.method !== 'POST') return refused('invalid_request', 405);
  const { token } = await formOf(request);
  if (token) {
    await revokeToken(token);
    options.later(() =>
      captureProductEvent({
        event: 'connected_app_disconnected',
        properties: { reason: 'revoked' },
        surface: 'api',
      }),
    );
  }
  // Answered the same whether or not the token was known (RFC 7009).
  return new Response(null, { headers: open, status: 200 });
}
