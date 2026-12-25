import { afterAll, describe, expect, test } from 'bun:test';
import { operations } from '@seawatts/api-contracts/operations';

// Every public operation, called as an API key against a real database
// (TEST_POSTGRES_URL, bun db:local): its answer must fit the contract's
// output, and nothing the contract leaves out may reach the caller.
const url = process.env.TEST_POSTGRES_URL;

describe.skipIf(!url)('the public contract, with a database', () => {
  if (url) process.env.POSTGRES_URL = url;
  process.env.CI ??= 'true';
  const loaded = Promise.all([
    import('@seawatts/db/auth-client').then(({ authDb }) => authDb),
    import('@seawatts/db/schema/organizations'),
    import('@seawatts/db/schema/users'),
    import('../src/operation-runtime'),
  ]);
  const suffix = Date.now().toString(36);
  const orgId = `org_contract_${suffix}`;
  const userId = `user_contract_${suffix}`;
  const seeded = loaded.then(async ([db, { OrgMembers, Orgs }, { Users }]) => {
    await db.insert(Users).values({
      email: `${userId}@example.com`,
      id: userId,
      name: 'Contract Test',
    });
    await db.insert(Orgs).values({
      id: orgId,
      name: `contract-${suffix}`,
      stripeCustomerId: 'cus_never_public',
    });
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

  test('every operation answers in its contract shape', async () => {
    await seeded;
    const [, , , { callOperation }] = await loaded;
    const principal = { apiKeyId: 'ak_contract', orgId, userId };
    const call = (id: string, input?: unknown) =>
      callOperation(principal, id, input);
    const link = (await call('links.create', {
      redirectUrl: 'https://example.com',
    })) as { id: string };
    const inputs: Record<string, unknown> = {
      'links.create': { redirectUrl: 'https://example.com/two' },
      'links.delete': { id: link.id },
      'links.get': { id: link.id },
      'links.setActive': { active: false, id: link.id },
      'org.updateName': { name: `contract-renamed-${suffix}` },
    };
    const answered: string[] = [];
    // Reads first, the delete last, so each call finds what it needs.
    const order = [...operations].sort(
      (a, b) =>
        Number(a.id === 'links.delete') - Number(b.id === 'links.delete'),
    );
    for (const operation of order) {
      await call(operation.id, inputs[operation.id]);
      answered.push(operation.id);
    }
    expect(answered.sort()).toEqual(operations.map((o) => o.id).sort());
    const org = await call('org.current');
    expect(JSON.stringify(org)).not.toContain('cus_never_public');
    expect(org).toMatchObject({
      id: orgId,
      name: `contract-renamed-${suffix}`,
    });
  });

  test("an MCP client gets answers that fit each tool's output schema", async () => {
    await seeded;
    const [, , , { callOperation }] = await loaded;
    const { Client, StreamableHTTPClientTransport } = await import(
      '@modelcontextprotocol/client'
    );
    const { handleMcpRequest } = await import('../src/mcp');
    const { describeOperations } = await import(
      '@seawatts/api-contracts/describe'
    );
    const principal = { apiKeyId: 'ak_contract', orgId, userId };
    const client = new Client({ name: 'contract', version: '1' });
    await client.connect(
      new StreamableHTTPClientTransport(new URL('http://test/api/mcp'), {
        fetch: (url, init) =>
          handleMcpRequest(new Request(url, init as RequestInit), {
            call: (id, input) => callOperation(principal, id, input),
            name: 'Contract',
            operations: describeOperations(),
            version: '1',
          }),
      }),
    );
    // The client checks structured answers against the tool's schema.
    for (const name of ['org_current', 'user_current', 'links_list']) {
      const result = await client.callTool({ arguments: {}, name });
      expect(result.isError).toBeFalsy();
    }
    const org = await client.callTool({ arguments: {}, name: 'org_current' });
    expect(org.structuredContent).toMatchObject({ id: orgId });
  });
});
