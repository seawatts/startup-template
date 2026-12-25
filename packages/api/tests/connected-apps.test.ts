import { afterAll, describe, expect, test } from 'bun:test';
import { createHash, randomBytes } from 'node:crypto';

// An AI app connecting over OAuth, end to end against a real database
// (TEST_POSTGRES_URL, bun db:local): register, the person's yes, the code
// for tokens, an MCP call with the access token, refresh rotation, a copied
// refresh token ending the connection, and revocation.
const url = process.env.TEST_POSTGRES_URL;
const issuer = 'http://localhost:3000';
const later = (task: () => unknown) => void task();

const form = (path: string, body: Record<string, string>) =>
  new Request(`${issuer}${path}`, {
    body: new URLSearchParams(body),
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    method: 'POST',
  });

describe.skipIf(!url)('connected apps, with a database', () => {
  if (url) process.env.POSTGRES_URL = url;
  process.env.CI ??= 'true';
  process.env.BETTER_AUTH_SECRET ??= 'connected-apps-test-secret-0123456789';
  process.env.APP_URL = issuer;
  const loaded = Promise.all([
    import('@seawatts/db/auth-client').then(({ authDb }) => authDb),
    import('@seawatts/db/schema/organizations'),
    import('@seawatts/db/schema/users'),
    import('../src/http/oauth'),
    import('../src/services/connected-apps'),
    import('../src/http/mcp-endpoint'),
  ]);
  const suffix = Date.now().toString(36);
  const orgId = `org_apps_${suffix}`;
  const userId = `user_apps_${suffix}`;
  const seeded = loaded.then(async ([db, { OrgMembers, Orgs }, { Users }]) => {
    await db
      .insert(Users)
      .values({ email: `${userId}@example.com`, id: userId, name: 'Apps' });
    await db.insert(Orgs).values({ id: orgId, name: `apps-${suffix}` });
    await db
      .insert(OrgMembers)
      .values({ organizationId: orgId, role: 'owner', userId });
  });
  afterAll(async () => {
    const [db, { Orgs }, { Users }] = await loaded;
    const { eq } = await import('drizzle-orm');
    await db.delete(Orgs).where(eq(Orgs.id, orgId));
    await db.delete(Users).where(eq(Users.id, userId));
  });

  const redirect = 'http://127.0.0.1:33418/callback';
  async function connect() {
    await seeded;
    const [, , , http, apps] = await loaded;
    const registered = await http.handleRegister(
      new Request(`${issuer}/api/oauth/register`, {
        body: JSON.stringify({
          client_name: 'Test App',
          redirect_uris: ['http://127.0.0.1/callback'],
        }),
        headers: { 'content-type': 'application/json' },
        method: 'POST',
      }),
    );
    expect(registered.status).toBe(201);
    const { client_id } = (await registered.json()) as { client_id: string };
    const verifier = randomBytes(32).toString('base64url');
    const request = {
      client_id,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256',
      // A program on this computer gets a new port each time.
      redirect_uri: redirect,
      resource: `${issuer}/api/mcp`,
      response_type: 'code',
      state: 'xyz',
    };
    expect(apps.readRequest({ issuer }, request)).toMatchObject({
      backTo: '127.0.0.1:33418',
      name: 'Test App',
    });
    const back = new URL(
      (await apps.allowRequest(
        { issuer },
        { organizationId: orgId, userId },
        request,
      )) ?? '',
    );
    expect(back.searchParams.get('state')).toBe('xyz');
    expect(back.searchParams.get('iss')).toBe(issuer);
    const code = back.searchParams.get('code') ?? '';
    const exchange = {
      client_id,
      code,
      code_verifier: verifier,
      grant_type: 'authorization_code',
      redirect_uri: redirect,
      resource: `${issuer}/api/mcp`,
    };
    const answered = await http.handleToken(
      form('/api/oauth/token', exchange),
      {
        later,
      },
    );
    expect(answered.status).toBe(200);
    const tokens = (await answered.json()) as {
      access_token: string;
      refresh_token: string;
    };
    // A code works once.
    const again = await http.handleToken(form('/api/oauth/token', exchange), {
      later,
    });
    expect(again.status).toBe(400);
    return { client_id, tokens };
  }

  const mcpCall = async (token: string) => {
    const [, , , , , { handleMcp }] = await loaded;
    return handleMcp(
      new Request(`${issuer}/api/mcp`, {
        body: JSON.stringify({ id: 1, jsonrpc: '2.0', method: 'tools/list' }),
        headers: {
          accept: 'application/json, text/event-stream',
          authorization: `Bearer ${token}`,
          'content-type': 'application/json',
        },
        method: 'POST',
      }),
      { later, productName: 'Test' },
    );
  };

  test('an app connects, calls MCP and renews its tokens', async () => {
    const { client_id, tokens } = await connect();
    expect((await mcpCall(tokens.access_token)).status).toBe(200);
    const [, , , http] = await loaded;
    const renewed = await http.handleToken(
      form('/api/oauth/token', {
        client_id,
        grant_type: 'refresh_token',
        refresh_token: tokens.refresh_token,
      }),
      { later },
    );
    expect(renewed.status).toBe(200);
    const next = (await renewed.json()) as { access_token: string };
    expect((await mcpCall(next.access_token)).status).toBe(200);
  });

  test('a refresh token used after its grace minute ends the connection', async () => {
    const { client_id, tokens } = await connect();
    const [, , , , apps] = await loaded;
    const asked = { client: client_id, refresh: tokens.refresh_token };
    const fresh = await apps.renewTokens(asked);
    const later2 = new Date(Date.now() + 2 * 60_000);
    await expect(apps.renewTokens(asked, later2)).rejects.toThrow();
    expect(await apps.principalOfAccessToken(fresh.access_token)).toBeNull();
    expect(await apps.principalOfAccessToken(tokens.access_token)).toBeNull();
  });

  test('revoking either token ends the connection', async () => {
    const { tokens } = await connect();
    const [, , , http] = await loaded;
    const revoked = await http.handleRevoke(
      form('/api/oauth/revoke', { token: tokens.refresh_token }),
      { later },
    );
    expect(revoked.status).toBe(200);
    const refused = await mcpCall(tokens.access_token);
    expect(refused.status).toBe(401);
    expect(refused.headers.get('www-authenticate')).toContain(
      `resource_metadata="${issuer}/.well-known/oauth-protected-resource"`,
    );
  });

  test('a request for another server, or without PKCE, is refused', async () => {
    const [, , , , apps] = await loaded;
    const { client_id } = apps.registerClient('Other', [redirect]);
    const base = {
      client_id,
      code_challenge: 'a'.repeat(43),
      code_challenge_method: 'S256',
      redirect_uri: redirect,
      response_type: 'code',
    };
    expect(apps.readRequest({ issuer }, base)).not.toBeNull();
    expect(
      apps.readRequest(
        { issuer },
        { ...base, resource: 'https://evil.test/mcp' },
      ),
    ).toBeNull();
    expect(
      apps.readRequest({ issuer }, { ...base, code_challenge_method: 'plain' }),
    ).toBeNull();
    expect(
      apps.readRequest(
        { issuer },
        { ...base, redirect_uri: 'https://evil.test/cb' },
      ),
    ).toBeNull();
    expect(
      apps.readRequest({ issuer }, { ...base, client_id: `${client_id}x` }),
    ).toBeNull();
  });

  test('discovery documents name the endpoints', async () => {
    const [, , , http] = await loaded;
    const server = (await http
      .handleAuthorizationServer(
        new Request(`${issuer}/.well-known/oauth-authorization-server`),
      )
      .json()) as Record<string, unknown>;
    expect(server).toMatchObject({
      authorization_endpoint: `${issuer}/app/connect`,
      code_challenge_methods_supported: ['S256'],
      issuer,
      token_endpoint: `${issuer}/api/oauth/token`,
    });
    const resource = (await http
      .handleProtectedResource(
        new Request(`${issuer}/.well-known/oauth-protected-resource/api/mcp`),
      )
      .json()) as Record<string, unknown>;
    expect(resource).toMatchObject({
      authorization_servers: [issuer],
      resource: `${issuer}/api/mcp`,
    });
  });
});
