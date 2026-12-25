import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises'; // Bun has no temp-dir primitive
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// The server runs workflows itself: a run started here is delivered by the
// workflow queue to this server's flow route, runs its step and finishes.
// The flow route is the one main.ts hands deliveries to.
// It needs the bundle (`bun run build`), which this test makes.

// Loaded here too, so the test also works from the repository root, where
// apps/server's bunfig.toml preload doesn't apply (the module loads once).
await import('../src/workflow-transform');

process.env.SKIP_ENV_VALIDATION ||= 'true';
process.env.POSTGRES_URL ||= 'postgres://app:app@127.0.0.1:1/app';

let server: ReturnType<typeof Bun.serve> | undefined;
let dataDir = '';

beforeAll(async () => {
  const build = Bun.spawn(['bun', 'x', 'workflow', 'build'], {
    cwd: `${import.meta.dir}/..`,
    stderr: 'inherit',
    stdout: 'ignore',
  });
  expect(await build.exited).toBe(0);
  dataDir = await mkdtemp(join(tmpdir(), 'workflow-data-'));
  process.env.WORKFLOW_LOCAL_DATA_DIR = dataDir;
  const { createApp } = await import('../src/app');
  const { loadWorkflowRoutes } = await import('../src/workflow-routes');
  const app = createApp({
    later: () => {},
    productName: 'Test',
    workflow: await loadWorkflowRoutes(),
  });
  server = Bun.serve({ fetch: app, hostname: '127.0.0.1', port: 0 });
  process.env.WORKFLOW_LOCAL_BASE_URL = `http://127.0.0.1:${server.port}`;
  // As main.ts does: the queue hands deliveries to the flow route in process.
  const { getWorld } = await import('workflow/runtime');
  const world = await getWorld();
  world.registerHandler?.('__wkf_workflow_', async (request) => app(request));
}, 60_000);

afterAll(async () => {
  await server?.stop(true);
  await rm(dataDir, { force: true, recursive: true });
});

test('a workflow started on the server runs to the end there', async () => {
  const { start } = await import('workflow/api');
  const { eventWorkflow } = await import('@seawatts/api/workflows/events');
  const run = await start(eventWorkflow, [
    {
      id: 'evt_test',
      name: 'apiKey.expired',
      payload: { apiKeyId: 'key_test', organizationId: 'org_test' },
      publishedAt: new Date().toISOString(),
    } as never,
    ['gone'],
  ]);
  // The handler named no longer exists, so its step answers `skipped`.
  expect(await run.returnValue).toEqual({
    event: 'apiKey.expired',
    handled: ['gone'],
  });
}, 30_000);
