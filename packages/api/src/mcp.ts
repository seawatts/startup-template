import {
  type CallToolResult,
  createMcpHandler,
  ProtocolError,
  ProtocolErrorCode,
  Server,
  type Tool,
} from '@modelcontextprotocol/server';
import type { DescribedOperation } from '@seawatts/api-contracts/describe';

// The Model Context Protocol server, on the official SDK: every catalog
// operation is a tool. Stateless, one exchange per request with nothing
// kept between two, so the caller's credential says who is asking each
// time, as it does for the API. The caller supplies the operations and how
// to run one, so this file knows nothing about API keys or the database.

export const mcpToolName = (operationId: string) =>
  operationId.replaceAll('.', '_');

export type McpHandlerOptions = {
  name: string;
  version: string;
  instructions?: string;
  operations: DescribedOperation[];
  /** Runs one operation; throws an Error with `code` for a refusal. */
  call: (operationId: string, input: unknown) => Promise<unknown>;
};

const isObjectSchema = (schema: DescribedOperation['outputSchema']) =>
  (schema as { type?: unknown }).type === 'object';

function toTool(operation: DescribedOperation): Tool {
  return {
    annotations: {
      destructiveHint:
        operation.access === 'write' && operation.destructive === true,
      idempotentHint: operation.access === 'read',
      openWorldHint: false,
      readOnlyHint: operation.access === 'read',
      title: operation.title,
    },
    description: `${operation.description} ${
      operation.access === 'read' ? 'Read only.' : 'Changes data.'
    }`,
    inputSchema: operation.inputSchema as Tool['inputSchema'],
    name: mcpToolName(operation.id),
    // MCP's structured answers are objects; a list stays text alone.
    ...(isObjectSchema(operation.outputSchema) && {
      outputSchema: operation.outputSchema as Tool['outputSchema'],
    }),
    title: operation.title,
  };
}

const refused = (text: string): CallToolResult => ({
  content: [{ text, type: 'text' }],
  isError: true,
});

/**
 * A refusal the model can act on (bad input, not allowed) is a tool result
 * marked as an error with its reason. Anything else hides its detail.
 */
function refusal(error: unknown): CallToolResult {
  const code = (error as { code?: unknown }).code;
  if (typeof code !== 'string' || code === 'INTERNAL_SERVER_ERROR')
    return refused('The operation failed.');
  return refused(`${code}: ${(error as Error).message}`);
}

function serverFor(options: McpHandlerOptions) {
  const server = new Server(
    { name: options.name, title: options.name, version: options.version },
    { capabilities: { tools: {} }, instructions: options.instructions },
  );
  server.setRequestHandler('tools/list', () => ({
    tools: options.operations.map(toTool),
  }));
  server.setRequestHandler('tools/call', async ({ params }) => {
    const operation = options.operations.find(
      (candidate) => mcpToolName(candidate.id) === params.name,
    );
    if (!operation)
      throw new ProtocolError(
        ProtocolErrorCode.InvalidParams,
        `Unknown tool ${params.name}`,
      );
    try {
      const value =
        (await options.call(operation.id, params.arguments)) ?? null;
      return {
        content: [{ text: JSON.stringify(value), type: 'text' }],
        ...(isObjectSchema(operation.outputSchema) && {
          structuredContent: value as Record<string, unknown>,
        }),
      };
    } catch (error) {
      return refusal(error);
    }
  });
  return server;
}

export function handleMcpRequest(
  request: Request,
  options: McpHandlerOptions,
): Promise<Response> {
  return createMcpHandler(() => serverFor(options), {
    maxSubscriptions: 0,
    // Our own failures are reported by the tool call; this is the SDK's.
    onerror: (error) =>
      console.error(
        JSON.stringify({ area: 'mcp', code: error.name, service: 'web' }),
      ),
  }).fetch(request);
}
