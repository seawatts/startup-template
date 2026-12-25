import { expect, test } from 'bun:test';
import {
  Client,
  StreamableHTTPClientTransport,
} from '@modelcontextprotocol/client';
import { handleMcpRequest, type McpHandlerOptions } from '../src/mcp';

const options: McpHandlerOptions = {
  call: async (id, input) => {
    if (id === 'things.remove')
      throw Object.assign(new Error('Not yours'), { code: 'FORBIDDEN' });
    if (id === 'things.break') throw new Error('secret detail');
    return { id, input };
  },
  name: 'Test',
  operations: [
    {
      access: 'read',
      description: 'Lists the things in the organization.',
      id: 'things.list',
      inputSchema: { properties: {}, type: 'object' },
      outputSchema: {
        properties: { id: { type: 'string' }, input: {} },
        type: 'object',
      },
      title: 'List things',
    },
    {
      access: 'write',
      description: 'Removes one thing for good.',
      destructive: true,
      id: 'things.remove',
      inputSchema: { properties: {}, type: 'object' },
      outputSchema: { type: 'array' },
      title: 'Remove a thing',
    },
    {
      access: 'write',
      description: 'Fails in a way the caller cannot fix.',
      id: 'things.break',
      inputSchema: { properties: {}, type: 'object' },
      outputSchema: { type: 'array' },
      title: 'Break',
    },
  ],
  version: '1',
};

/** An agent on the official client, talking to the handler directly. */
async function agent() {
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(
    new StreamableHTTPClientTransport(new URL('http://test/api/mcp'), {
      fetch: (url, init) =>
        handleMcpRequest(new Request(url, init as RequestInit), options),
    }),
  );
  return client;
}

const text = (result: { content: unknown }) =>
  (result.content as { text?: string }[])[0]?.text ?? '';

test('the official client connects and names the server', async () => {
  const client = await agent();
  expect(client.getServerVersion()?.name).toBe('Test');
  expect(client.getServerCapabilities()?.tools).toBeDefined();
});

test('tools/list names every operation and marks reads and removals', async () => {
  const { tools } = await (await agent()).listTools();
  expect(tools.map((tool) => tool.name)).toEqual([
    'things_list',
    'things_remove',
    'things_break',
  ]);
  expect(tools[0]?.annotations?.readOnlyHint).toBe(true);
  expect(tools[0]?.outputSchema?.type).toBe('object');
  expect(tools[1]?.annotations?.destructiveHint).toBe(true);
  // A list's answer has no object schema, so it has none.
  expect(tools[1]?.outputSchema).toBeUndefined();
});

test('tools/call runs the operation and returns text and structured content', async () => {
  const result = await (await agent()).callTool({
    arguments: { limit: 2 },
    name: 'things_list',
  });
  expect(JSON.parse(text(result))).toEqual({
    id: 'things.list',
    input: { limit: 2 },
  });
  expect(result.structuredContent).toEqual({
    id: 'things.list',
    input: { limit: 2 },
  });
  expect(result.isError).toBeFalsy();
});

test('a refusal is a tool error with its reason; an outage hides detail', async () => {
  const client = await agent();
  const refused = await client.callTool({ name: 'things_remove' });
  expect(refused.isError).toBe(true);
  expect(text(refused)).toBe('FORBIDDEN: Not yours');
  const broken = await client.callTool({ name: 'things_break' });
  expect(broken.isError).toBe(true);
  expect(text(broken)).not.toContain('secret');
});

test('an unknown tool is a protocol error', async () => {
  const client = await agent();
  await expect(client.callTool({ name: 'nope' })).rejects.toThrow(
    'Unknown tool nope',
  );
});
