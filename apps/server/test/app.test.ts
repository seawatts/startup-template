import { expect, test } from 'bun:test';

// Routing and the refusals that need no database. Each handler's own
// behavior is tested in packages/api; this is where the server sends what.
process.env.SKIP_ENV_VALIDATION ||= 'true';
process.env.POSTGRES_URL ||= 'postgres://app:app@127.0.0.1:1/app';
const { createApp } = await import('../src/app');

const app = createApp({ later: () => {}, productName: 'Test' });
const call = (path: string, init?: RequestInit) =>
  app(new Request(`http://api.test${path}`, init));

test('health answers, with or without a database here', async () => {
  const response = await call('/api/health');
  const { status } = (await response.json()) as { status: string };
  expect([response.status, status]).toEqual(
    response.ok ? [200, 'healthy'] : [503, 'unhealthy'],
  );
});

test('the public catalog and OpenAPI need no key', async () => {
  const catalog = (await (await call('/api/v1')).json()) as {
    operations: unknown[];
  };
  expect(catalog.operations.length).toBeGreaterThan(0);
  const openapi = (await (await call('/api/v1/openapi.json')).json()) as {
    servers: { url: string }[];
  };
  expect(openapi.servers[0]?.url).toBe('http://api.test');
});

test('an operation without a key, MCP without a key, and cron without its secret are refused', async () => {
  expect((await call('/api/v1/links.list', { method: 'POST' })).status).toBe(
    401,
  );
  expect((await call('/api/mcp', { method: 'POST' })).status).toBe(401);
  expect((await call('/api/cron/schedules')).status).toBe(401);
});

test("a write from another site's page is refused", async () => {
  const response = await call('/api/rpc/links/create', {
    headers: { origin: 'https://elsewhere.test' },
    method: 'POST',
  });
  expect(response.status).toBe(403);
});

test('a write from APP_URL, the web app in front, is let through', async () => {
  process.env.APP_URL = 'https://app.test';
  const response = await call('/api/rpc/links/create', {
    body: '{}',
    headers: { 'content-type': 'application/json', origin: 'https://app.test' },
    method: 'POST',
  });
  delete process.env.APP_URL;
  // Past the origin check: oRPC answers that nobody is signed in.
  expect(response.status).toBe(401);
});

test('unknown paths and workflow routes without a bundle are 404', async () => {
  expect((await call('/nothing')).status).toBe(404);
  expect(
    (await call('/.well-known/workflow/v1/flow', { method: 'POST' })).status,
  ).toBe(404);
});

test('AI apps find how to sign in, and a bad registration is refused', async () => {
  const server = (await (
    await call('/.well-known/oauth-authorization-server')
  ).json()) as { token_endpoint: string };
  expect(server.token_endpoint).toEndWith('/api/oauth/token');
  const resource = await call('/.well-known/oauth-protected-resource/api/mcp');
  expect(((await resource.json()) as { resource: string }).resource).toEndWith(
    '/api/mcp',
  );
  const mcp = await call('/api/mcp', { method: 'POST' });
  expect(mcp.headers.get('www-authenticate')).toContain('resource_metadata=');
  const registered = await call('/api/oauth/register', {
    body: JSON.stringify({ redirect_uris: ['ftp://nope'] }),
    headers: { 'content-type': 'application/json' },
    method: 'POST',
  });
  expect(registered.status).toBe(400);
});
