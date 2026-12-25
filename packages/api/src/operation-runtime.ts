import { createRouterClient, ORPCError } from '@orpc/server';
import { publicOutput } from '@seawatts/api-contracts/describe';
import {
  type OperationId,
  operations,
} from '@seawatts/api-contracts/operations';
import { type ApiKeyPrincipal, apiKeyContext } from './api-key-context';
import { appRouter } from './root';

// Runs the public catalog (@seawatts/api-contracts) as an API key. Each
// operation's input, output and JSON Schema live in the contract
// (`describeOperations` there); this is the server half.

const at = (tree: unknown, path: string[]) =>
  path.reduce<unknown>(
    (node, key) => (node as Record<string, unknown> | undefined)?.[key],
    tree,
  );

export class OperationError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

// Runs one catalog operation as the key's person and organization, through
// the same procedure (and so the same checks) the app uses. Only ids in the
// catalog are reachable: a procedure left out cannot be called by name.
export async function callOperation(
  principal: ApiKeyPrincipal,
  id: string,
  input: unknown,
) {
  if (!operations.some((operation) => operation.id === id))
    throw new OperationError('NOT_FOUND', 404, `Unknown operation ${id}`);
  const client = createRouterClient(appRouter, {
    context: apiKeyContext(principal),
  });
  const call = at(client, id.split('.')) as (
    input: unknown,
  ) => Promise<unknown>;
  try {
    // The answer is cut to the contract's output: only named fields leave.
    return publicOutput(id as OperationId, await call(input ?? {}));
  } catch (error) {
    if (error instanceof ORPCError)
      throw new OperationError(error.code, error.status, error.message);
    throw error;
  }
}
