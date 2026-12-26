// This package's sign-in as a server of its own, so a test can choose the
// environment that it starts with. Prints its address. DELETE removes the
// person with that id.
const server = Bun.serve({
  async fetch(request) {
    const { auth } = await loaded;
    if (request.method !== 'DELETE') return auth.handler(request);
    const { internalAdapter } = await auth.$context;
    await internalAdapter.deleteUser(new URL(request.url).pathname.slice(1));
    return new Response();
  },
  port: 0,
});
process.env.BETTER_AUTH_URL = `http://localhost:${server.port}`;
const loaded = import('../../src/server');
await loaded;
console.log(process.env.BETTER_AUTH_URL);
