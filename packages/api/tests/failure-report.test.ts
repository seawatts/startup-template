import { expect, spyOn, test } from 'bun:test';
import { createRouterClient, ORPCError } from '@orpc/server';
import { type SentError, sendServerErrorsTo } from '@seawatts/analytics/errors';

process.env.POSTGRES_URL ??= 'postgres://localhost:5432/unused';
process.env.CI ??= 'true';

test("a procedure's unexpected error is reported, without what was typed", async () => {
  const { publicProcedure, reportFailuresInTests } = await import(
    '../src/orpc'
  );
  const sent: SentError[] = [];
  const lines: unknown[] = [];
  const log = spyOn(console, 'error').mockImplementation((...line) => {
    lines.push(...line);
  });
  sendServerErrorsTo((error) => {
    sent.push(error);
  });
  reportFailuresInTests(true);
  try {
    const api = createRouterClient(
      {
        links: {
          expected: publicProcedure.handler(() => {
            throw new ORPCError('NOT_FOUND');
          }),
          save: publicProcedure.handler(() => {
            throw new Error(
              'Failed query: insert into "links" values ($1)\nparams: typed',
              { cause: Object.assign(new Error('typed'), { code: '23505' }) },
            );
          }),
        },
      },
      {
        context: {
          apiKey: null,
          auth: { orgId: 'org_1', userId: 'user_1' },
        } as never,
      },
    );
    await expect(api.links.save()).rejects.toThrow(
      'The request could not be completed.',
    );
    await expect(api.links.expected()).rejects.toThrow();
    await new Promise((resolve) => setTimeout(resolve, 10));
  } finally {
    reportFailuresInTests(false);
    sendServerErrorsTo(null);
    log.mockRestore();
  }
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({
    fingerprint: 'web:rpc.links.save:Error:23505',
    organizationId: 'org_1',
    userId: 'user_1',
  });
  expect(JSON.stringify([sent, lines])).not.toContain('typed');
});
