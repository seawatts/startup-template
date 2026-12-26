import { execFile } from 'node:child_process'; // also runs on Node after a rollback
import { createRequire } from 'node:module'; // Bun has no other way to resolve from a folder
import { promisify } from 'node:util';
import { building } from '@seawatts/utils/hosting';

// Workflow runs and their queue in our own Postgres (docs/agents/server.md).
// A host that gives the app a database for them says so with
// WORKFLOW_POSTGRES_URL; seacloud does. Vercel has a queue of its own.

const world = '@workflow/world-postgres';

/**
 * Names the backend and makes its tables. True when there is one. Runs
 * before the first `getWorld()`, which keeps what it finds.
 */
export async function preparePostgresWorld(env = process.env) {
  if (!env.WORKFLOW_POSTGRES_URL || building(env)) return false;
  // `next start` has already written 'local' here, so this replaces it.
  env.WORKFLOW_TARGET_WORLD = world;
  // During a deploy two versions run side by side. At the package's defaults
  // (10 connections each) they ask for more than the login may open (20).
  env.WORKFLOW_POSTGRES_MAX_POOL_SIZE ??= '5';
  env.WORKFLOW_POSTGRES_WORKER_CONCURRENCY ??= '5';
  // The package's own setup, which does nothing when all is there. A process
  // of its own, because it ends with `process.exit`.
  const setup = createRequire(
    /* turbopackIgnore: true */ `${process.cwd()}/package.json`,
  ).resolve(/* turbopackIgnore: true */ `${world}/cli`);
  try {
    await promisify(execFile)(process.execPath, [setup], {
      env: { ...env },
      timeout: 60_000,
    });
  } catch {
    // Its output names the database's address, so it stays out of the log.
    throw new Error('The workflow tables could not be made');
  }
  return true;
}

/** Prepares the backend and starts taking work from its queue. */
export async function startPostgresWorld() {
  if (!(await preparePostgresWorld())) return;
  const { getWorld } = await import('workflow/runtime');
  const backend = await getWorld();
  await backend.start?.();
}
