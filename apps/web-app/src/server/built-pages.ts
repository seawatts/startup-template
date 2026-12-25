import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, gzip } from 'node:zlib';
import { defineHandler } from 'nitro';
import { publicPages } from '~/lib/marketing/public-pages';

// Our own server sends the HTML the build wrote for a public page, already
// compressed, instead of rendering it again for every visitor. On Vercel the
// CDN does this, so this file is not in that build (vite.config.ts).
// node:*: the web app's code stays loadable without Bun (docs/agents/bun.md).

type Page = { br: Buffer; etag: string; gzip: Buffer; html: Buffer };

const built = join(dirname(process.argv[1] ?? ''), '../public');
const pages = new Map<string, Promise<Page | null>>();
const known = new Set<string>(publicPages);

async function load(path: string): Promise<Page | null> {
  const html = await readFile(join(built, path, 'index.html')).catch(
    () => null,
  );
  // The build itself asks for the page before the file exists.
  if (!html) return null;
  const [br, zipped] = await Promise.all([
    promisify(brotliCompress)(html),
    promisify(gzip)(html),
  ]);
  const etag = `"${createHash('sha256').update(html).digest('base64url').slice(0, 22)}"`;
  return { br, etag, gzip: zipped, html };
}

export default defineHandler(async ({ req, url }) => {
  const path = url.pathname;
  if (
    req.method !== 'GET' ||
    !(known.has(path) || /^\/blog\/[\w-]+$/.test(path))
  )
    return;
  let loading = pages.get(path);
  if (!loading) {
    loading = load(path);
    // A post that does not exist is not remembered, or anyone could fill
    // the memory with made-up addresses.
    if (await loading) pages.set(path, loading);
  }
  const page = await loading;
  if (!page) return;
  const headers = new Headers({
    'cache-control': 'public, max-age=0, must-revalidate',
    'content-type': 'text/html; charset=utf-8',
    etag: page.etag,
    vary: 'Accept-Encoding',
  });
  if (req.headers.get('if-none-match') === page.etag)
    return new Response(null, { headers, status: 304 });
  const accepted = req.headers.get('accept-encoding') ?? '';
  const encoding = (['br', 'gzip'] as const).find((name) =>
    accepted.includes(name),
  );
  if (encoding) headers.set('content-encoding', encoding);
  return new Response(new Uint8Array(encoding ? page[encoding] : page.html), {
    headers,
  });
});
