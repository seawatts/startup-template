import { oc } from '@orpc/contract';
import type { z } from 'zod';
import { type OperationId, operations } from './operations';
import * as schemas from './schemas';

// The public operations as an oRPC contract: each one's route, input and
// output. One entry per catalog operation (operations.ts); a test fails when
// the two disagree.

type Schemas = { input?: z.ZodType; output: z.ZodType };

export const operationSchemas = {
  'apiKeyUsage.recent': {
    input: schemas.apiKeyUsageRecentInput,
    output: schemas.usageRecord.array(),
  },
  'apiKeyUsage.stats': {
    input: schemas.apiKeyUsageStatsInput,
    output: schemas.usageCount.array(),
  },
  'billing.getSubscriptionStatus': {
    output: schemas.subscriptionStatusOutput,
  },
  'links.create': { input: schemas.linksCreateInput, output: schemas.link },
  'links.delete': { input: schemas.linkIdInput, output: schemas.deleted },
  'links.get': { input: schemas.linkIdInput, output: schemas.link },
  'links.list': { input: schemas.linksListInput, output: schemas.link.array() },
  'links.setActive': {
    input: schemas.linksSetActiveInput,
    output: schemas.link,
  },
  'org.current': { output: schemas.organization },
  'org.updateName': {
    input: schemas.orgUpdateNameInput,
    output: schemas.organization,
  },
  'orgMembers.all': { output: schemas.member.array() },
  'user.current': { output: schemas.person },
} as const satisfies Record<OperationId, Schemas>;

export type OperationInput<Id extends OperationId> =
  (typeof operationSchemas)[Id] extends { input: z.ZodType }
    ? z.input<(typeof operationSchemas)[Id]['input']>
    : undefined;
export type OperationOutput<Id extends OperationId> = z.output<
  (typeof operationSchemas)[Id]['output']
>;

function procedure(id: OperationId) {
  const operation = operations.find((entry) => entry.id === id);
  const { input, output } = operationSchemas[id] as Schemas;
  const route = oc.route({
    method: operation?.access === 'read' ? 'GET' : 'POST',
    path: `/${id}`,
    summary: operation?.title,
  });
  return (input ? route.input(input) : route).output(output);
}

/** `contract.links.create` and so on, for an oRPC server or client. */
export const contract = Object.fromEntries(
  [...new Set(operations.map((entry) => entry.id.split('.')[0] ?? ''))].map(
    (area) => [
      area,
      Object.fromEntries(
        operations
          .filter((entry) => entry.id.startsWith(`${area}.`))
          .map((entry) => [entry.id.split('.')[1], procedure(entry.id)]),
      ),
    ],
  ),
);
