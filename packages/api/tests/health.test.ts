import { expect, spyOn, test } from 'bun:test';
import { handleHealth } from '../src/http/health';

test('healthy when every part works', async () => {
  const response = await handleHealth({ database: async () => {} });
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ status: 'healthy' });
});

test('a failing part is named, and the reason goes to no one', async () => {
  const log = spyOn(console, 'error').mockImplementation(() => {});
  const response = await handleHealth({
    database: async () => {
      throw new Error('postgres://app:hunter2@db refused');
    },
    settings: async () => {},
  });
  const answer = await response.text();
  const logged = JSON.stringify(log.mock.calls);
  log.mockRestore();
  expect(response.status).toBe(503);
  expect(JSON.parse(answer)).toEqual({
    failed: ['database'],
    status: 'unhealthy',
  });
  expect(answer + logged).not.toContain('hunter2');
});

test('callers at the same moment share one check', async () => {
  let ran = 0;
  const parts = {
    database: async () => {
      ran++;
      await Bun.sleep(5);
    },
  };
  await Promise.all([handleHealth(parts), handleHealth(parts)]);
  expect(ran).toBe(1);
});
