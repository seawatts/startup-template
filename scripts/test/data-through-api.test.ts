import { expect, test } from 'bun:test';

// The house standard: every read and write goes through an oRPC procedure,
// so the app, the public REST API, OpenAPI, the SDK, the CLI and the MCP
// server all get it from one contract (docs/agents/api.md). Two things would
// route around that, and this test refuses both:
//
// 1. A server function (`createServerFn`) or server action. It is a second,
//    private API that no other interface can call, with its own auth and
//    error handling.
// 2. A route file that reads data. Pages are a static frame; their parts
//    read through oRPC with React Query on the client. A loader may read the
//    session to redirect or 404, nothing more.

const root = `${import.meta.dir}/../..`;

async function files(pattern: string) {
  const found: string[] = [];
  for await (const path of new Bun.Glob(pattern).scan({ cwd: root }))
    if (!path.includes('/node_modules/')) found.push(path);
  return found;
}

// Who is asking (to redirect or 404), and the static API reference, which is
// built from the catalog's own description.
const mayHaveServerFunctions = new Set([
  'apps/web-app/src/lib/marketing/api-reference.ts',
  'apps/web-app/src/lib/session.ts',
]);

test('no server functions or server actions', async () => {
  const offenders: string[] = [];
  for (const path of await files('{apps,packages}/*/src/**/*.{ts,tsx}')) {
    if (mayHaveServerFunctions.has(path)) continue;
    const text = await Bun.file(`${root}/${path}`).text();
    if (/^\s*['"]use server['"]|\bcreateServerFn\b/m.test(text))
      offenders.push(path);
  }
  // Move each into a procedure in packages/api/src/router and call it with
  // useMutation(api.<area>.<name>.mutationOptions()).
  expect(offenders).toEqual([]);
});

const dataModules =
  /(?:from |import\()\s*['"](@seawatts\/db\/[^'"]+|@seawatts\/api\/(?!react\/)[^'"]+|@seawatts\/auth\/(?:server|session-reader)|@seawatts\/stripe(?:\/[^'"]+)?)['"]/g;

test('route files read no data', async () => {
  const offenders: string[] = [];
  const routes = await files('apps/web-app/src/routes/**/*.{ts,tsx}');
  expect(routes.length).toBeGreaterThan(20);
  for (const path of routes) {
    const text = await Bun.file(`${root}/${path}`).text();
    for (const [, module] of text.matchAll(dataModules))
      offenders.push(`${path} imports ${module}`);
    if (
      /prefetchQuery|ensureQueryData|HydrationBoundary|createCaller/.test(text)
    )
      offenders.push(`${path} prefetches on the server`);
  }
  // Read it in a component with useQuery(api.<area>.<name>.queryOptions()).
  expect(offenders).toEqual([]);
});
