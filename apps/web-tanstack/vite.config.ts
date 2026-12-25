import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import react from '@vitejs/plugin-react';
import { nitro } from 'nitro/vite';
import { defineConfig } from 'vite';
import { workflow } from 'workflow/vite';

// Comparison build: the same page components as apps/web-app, served by
// TanStack Start. `~` points at the Next app's source so both apps run the
// very same UI code; the few Next imports in it resolve to small adapters
// in src/lib/next-compat (a real move would rewrite those imports).
const webApp = path.resolve(import.meta.dirname, '../web-app/src');
const compat = path.resolve(import.meta.dirname, 'src/lib/next-compat');

// The browser bundle reads only public settings.
const publicEnv = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => key.startsWith('NEXT_PUBLIC_')),
);

export default defineConfig({
  // Only the browser: the server reads its real environment.
  environments: {
    client: {
      define: { 'process.env': JSON.stringify({ CI: '1', ...publicEnv }) },
    },
  },
  plugins: [
    tailwindcss(),
    tanstackStart({
      // Public pages are built ahead as HTML; signed-in pages render per
      // request.
      pages: [{ path: '/' }],
      prerender: {
        autoStaticPathsDiscovery: false,
        crawlLinks: false,
        enabled: true,
        filter: (page) => page.path === '/',
      },
    }),
    react(),
    // One server for pages and the API: a Vercel function on Vercel, a Bun
    // server anywhere else.
    nitro({
      handlers: [
        { handler: './src/server/api.ts', route: '/api/**' },
        { handler: './src/server/api.ts', route: '/s/**' },
        {
          handler: './src/server/api.ts',
          route: '/.well-known/oauth-authorization-server',
        },
        {
          handler: './src/server/api.ts',
          route: '/.well-known/oauth-protected-resource/**',
        },
      ],
      plugins: ['./src/server/workflows.ts'],
      preset: process.env.VERCEL ? 'vercel' : 'bun',
      // The same public files (logo, images, favicons) as the Next app.
      publicAssets: [
        { dir: path.resolve(import.meta.dirname, '../web-app/public') },
      ],
      vercel: { functions: { runtime: 'bun1.x' } },
    }),
    workflow(),
  ],
  publicDir: path.resolve(import.meta.dirname, '../web-app/public'),
  resolve: {
    alias: [
      // The Next app resolves these two through its tsconfig paths.
      {
        find: /^@seawatts\/(analytics|stripe)\/(.*)$/,
        replacement: path.resolve(
          import.meta.dirname,
          '../../packages/$1/src/$2',
        ),
      },
      { find: /^~\/env$/, replacement: path.join(compat, 'env.ts') },
      { find: /^next\/link$/, replacement: path.join(compat, 'link.tsx') },
      { find: /^next\/image$/, replacement: path.join(compat, 'image.tsx') },
      {
        find: /^next\/navigation$/,
        replacement: path.join(compat, 'navigation.ts'),
      },
      {
        find: /^next\/web-vitals$/,
        replacement: path.join(compat, 'web-vitals.ts'),
      },
      {
        find: /^@vercel\/speed-insights\/next$/,
        replacement: '@vercel/speed-insights/react',
      },
      { find: /^~\/(.*)$/, replacement: `${webApp}/$1` },
    ],
  },
  server: { port: 3200 },
});
