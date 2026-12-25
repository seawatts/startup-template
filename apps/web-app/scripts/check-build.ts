// Starts the build the way the host will: from its own files alone, in an
// empty folder, on the runtime production uses. The working copy has all of
// node_modules, so a package the build failed to include, or one that only
// another runtime can load, answers here and fails in production.
//
//   bun run check:build    after `bun run build`, which runs it too
//
// Each request expects what the address gives a caller with no credentials
// (the same list as `bun check:deploy`), without the ones that read the
// database.
import { cp, mkdtemp, rm } from 'node:fs/promises'; // Bun has no directory primitive
import { tmpdir } from 'node:os'; // Bun has no temp-directory primitive
import { join, resolve } from 'node:path'; // Bun has no path primitive
import { checkDeploy } from '../../../scripts/check-deploy';

const app = resolve(import.meta.dir, '..');
const vercel = join(app, '.vercel/output/functions/__server.func');
const onVercel = !!process.env.VERCEL;

const folder = await mkdtemp(join(tmpdir(), 'check-build-'));
await cp(onVercel ? vercel : join(app, '.output'), folder, {
  recursive: true,
});

// Vercel calls the function's `fetch`; elsewhere the build is a server.
const start = onVercel
  ? [
      'bun',
      '-e',
      `const { default: server } = await import('${folder}/index.mjs'); Bun.serve({ fetch: (request) => server.fetch(request, {}), port: process.env.PORT })`,
    ]
  : ['bun', 'server/index.mjs'];
const port = 20_000 + Math.floor(Math.random() * 20_000);
const server = Bun.spawn(start, {
  cwd: folder,
  env: {
    ...process.env,
    HOST: '127.0.0.1',
    NODE_ENV: 'production',
    PORT: String(port),
    // Not a hosted server: open no connections, start no schedules.
    TSS_PRERENDERING: 'true',
    VERCEL: undefined,
  },
  stderr: 'inherit',
  stdout: 'inherit',
});

let failed = true;
try {
  const base = `http://127.0.0.1:${port}`;
  const answers = () =>
    fetch(`${base}/api/health`).then(
      () => true,
      () => false,
    );
  for (let tries = 0; tries < 100 && !(await answers()); tries++)
    await Bun.sleep(100);
  failed = !(await checkDeploy(base, { database: false }));
} finally {
  server.kill();
  await rm(folder, { force: true, recursive: true });
}
process.exit(failed ? 1 : 0);
