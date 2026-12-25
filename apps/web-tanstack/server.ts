// The production server for the comparison app, on Bun.serve: built files
// from dist/client (gzipped once at start, like `next start` compresses),
// the API proxied to the API server, and every other page rendered by
// TanStack Start's handler.
import path from 'node:path';

const port = Number(process.env.PORT ?? 3200);
const apiUrl = process.env.API_URL ?? 'http://localhost:3100';
const clientDir = path.join(import.meta.dir, 'dist/client');
const serverEntry = './dist/server/server.js';
const { default: app } = (await import(serverEntry)) as {
  default: { fetch: (request: Request) => Promise<Response> };
};

type Asset = {
  body: Uint8Array<ArrayBuffer>;
  etag: string;
  gzip: Uint8Array<ArrayBuffer>;
  type: string;
};
const assets = new Map<string, Asset>();
for await (const file of new Bun.Glob('**/*').scan(clientDir)) {
  const blob = Bun.file(path.join(clientDir, file));
  const body = new Uint8Array(await blob.arrayBuffer());
  const route = `/${file}`.replace(/\/index\.html$/, '/');
  assets.set(route, {
    body,
    etag: `"${Bun.hash(body).toString(36)}"`,
    gzip: new Uint8Array(Bun.gzipSync(body)),
    type: blob.type,
  });
}

const wantsGzip = (request: Request) =>
  (request.headers.get('accept-encoding') ?? '').includes('gzip');

const serveAsset = (request: Request, asset: Asset, pathname: string) => {
  if (request.headers.get('if-none-match') === asset.etag)
    return new Response(null, { headers: { etag: asset.etag }, status: 304 });
  const gzip = wantsGzip(request);
  return new Response(gzip ? asset.gzip : asset.body, {
    headers: {
      'cache-control': pathname.startsWith('/assets/')
        ? 'public, max-age=31536000, immutable'
        : 'public, max-age=0, must-revalidate',
      'content-type': asset.type,
      etag: asset.etag,
      ...(gzip ? { 'content-encoding': 'gzip' } : {}),
      vary: 'accept-encoding',
    },
  });
};

Bun.serve({
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/s/')) {
      const target = new URL(url.pathname + url.search, apiUrl);
      const headers = new Headers(request.headers);
      headers.delete('host');
      const upstream = await fetch(target, {
        body: request.body,
        headers,
        method: request.method,
        redirect: 'manual',
      });
      // fetch has already decoded the body.
      const out = new Headers(upstream.headers);
      out.delete('content-encoding');
      out.delete('content-length');
      return new Response(upstream.body, {
        headers: out,
        status: upstream.status,
      });
    }
    const asset = assets.get(url.pathname);
    if (asset) return serveAsset(request, asset, url.pathname);
    const response = await app.fetch(request);
    if (!wantsGzip(request) || !response.body) return response;
    const type = response.headers.get('content-type') ?? '';
    if (!type.startsWith('text/html')) return response;
    const headers = new Headers(response.headers);
    headers.set('content-encoding', 'gzip');
    headers.delete('content-length');
    return new Response(
      response.body.pipeThrough(new CompressionStream('gzip')),
      { headers, status: response.status },
    );
  },
  port,
});
console.log(`web-tanstack on http://localhost:${port}`);
