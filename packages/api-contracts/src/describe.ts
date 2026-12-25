import { z } from 'zod';
import { operationSchemas } from './contract';
import { type Operation, type OperationId, operations } from './operations';

// Every public operation with its input and output as JSON Schema: what
// REST's catalog, OpenAPI, MCP tools, the CLI and the API reference read.

export type JsonSchema = Record<string, unknown>;
export type DescribedOperation = Operation & {
  inputSchema: JsonSchema;
  outputSchema: JsonSchema;
};

const noInput: JsonSchema = {
  additionalProperties: false,
  properties: {},
  type: 'object',
};

function jsonSchema(schema: z.ZodType, io: 'input' | 'output') {
  const { $schema: _, ...rest } = z.toJSONSchema(schema, {
    io,
    unrepresentable: 'any',
  }) as JsonSchema;
  return rest;
}

let described: DescribedOperation[] | undefined;
export function describeOperations(): DescribedOperation[] {
  described ??= operations.map((operation) => {
    const schemas: { input?: z.ZodType; output: z.ZodType } =
      operationSchemas[operation.id as OperationId];
    return {
      ...operation,
      inputSchema: schemas.input ? jsonSchema(schemas.input, 'input') : noInput,
      outputSchema: jsonSchema(schemas.output, 'output'),
    };
  });
  return described;
}

/** The public answer: the server's result after JSON, cut to the contract. */
export function publicOutput(id: OperationId, result: unknown) {
  const json = result === undefined ? null : JSON.parse(JSON.stringify(result));
  return operationSchemas[id].output.parse(json);
}
