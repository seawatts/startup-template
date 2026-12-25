import { describeOperations } from '@seawatts/api-contracts/describe';
import { readApiKey, recordApiKeyUse } from '../api-key-context';
import { handleMcpRequest } from '../mcp';
import { callOperation } from '../operation-runtime';
import type { Later } from './later';
import { addressesOf, resourceMetadataUrl } from './oauth';

// The MCP server (`/api/mcp`): every catalog operation as a tool, for
// Claude and other MCP clients. Same credential and the same procedures as
// /api/v1, so a tool can do exactly what the API key can.
export async function handleMcp(
  request: Request,
  options: { later: Later; productName: string },
): Promise<Response> {
  const principal = await readApiKey(request.headers);
  if (!principal)
    return new Response('Send an active API key as a Bearer token', {
      // Where an app finds how to sign in (RFC 9728), so Claude and others
      // connect with OAuth instead of a pasted key.
      headers: {
        'WWW-Authenticate': `Bearer resource_metadata="${resourceMetadataUrl(addressesOf(request))}"`,
      },
      status: 401,
    });
  options.later(() => recordApiKeyUse(principal));
  return handleMcpRequest(request, {
    call: (id, input) => callOperation(principal, id, input),
    instructions: `Tools read and change the ${options.productName} organization this API key belongs to.`,
    name: options.productName,
    operations: describeOperations(),
    version: '1',
  });
}
