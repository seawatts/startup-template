// knip loads this file on Node, so no `Bun.*` here.
import { readdirSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import posthogSourceMaps from '@posthog/rollup-plugin';
import tailwindcss from '@tailwindcss/vite';
import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import react from '@vitejs/plugin-react';
import { nitro } from 'nitro/vite';
import { defineConfig } from 'vite';
import { imagetools } from 'vite-imagetools';
import { workflow } from 'workflow/vite';
import { publicPages } from './src/lib/marketing/public-pages.ts';
import { blogPosts } from './vite-plugins/blog-posts.ts';

const { env } = process;

// The address and environment of a Vercel deployment, for the browser.
env.NEXT_PUBLIC_VERCEL_ENV ??= env.VERCEL_ENV ?? '';
if (env.VERCEL_PROJECT_PRODUCTION_URL)
  env.NEXT_PUBLIC_APP_URL ??= `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`;

// Public settings are written into the code by the build, browser and
// server alike. The names keep the NEXT_PUBLIC_ prefix they have in
// Infisical, on Vercel and in the CLI.
const publicSettings = Object.fromEntries(
  Object.entries(env)
    .filter(([name, value]) => name.startsWith('NEXT_PUBLIC_') && value)
    .map(([name, value]) => [`process.env.${name}`, JSON.stringify(value)]),
);

const blogPages = readdirSync(`${import.meta.dirname}/content`)
  .filter((file) => file.endsWith('.mdx'))
  .map((file) => `/blog/${basename(file, '.mdx')}`);

// Every address the API answers. With API_URL set, the standalone API
// server (apps/server) answers them and this app serves only pages; the
// browser still talks to one address, so cookies and the Origin check work
// as before (docs/agents/server.md).
const apiRoutes = [
  '/api/**',
  '/s/**',
  '/.well-known/oauth-authorization-server',
  '/.well-known/oauth-protected-resource/**',
];
const apiUrl = env.API_URL?.replace(/\/$/, '');

const uploadSourceMaps =
  env.CI && env.POSTHOG_PERSONAL_API_KEY && env.POSTHOG_ENV_ID;

export default defineConfig({
  define: publicSettings,
  environments: {
    // A setting without a value reads as undefined in the browser, where
    // there is no `process`. The server reads its real environment.
    client: {
      build: { sourcemap: uploadSourceMaps ? 'hidden' : false },
      define: { 'process.env': '{}' },
    },
  },
  plugins: [
    blogPosts(),
    imagetools(),
    tailwindcss(),
    tanstackStart({
      // Public pages are built ahead as HTML; signed-in pages render per
      // request.
      pages: [...publicPages, ...blogPages].map((path) => ({
        path,
        prerender: { enabled: true },
      })),
      prerender: {
        autoStaticPathsDiscovery: false,
        crawlLinks: false,
        enabled: true,
        failOnError: true,
      },
    }),
    react(),
    // One server for pages and the API: a Vercel function on Vercel, a Bun
    // server anywhere else. `bunVersion` in vercel.json picks the runtime.
    nitro({
      // Vercel compresses what it serves; our own server sends these copies.
      compressPublicAssets: !env.VERCEL,
      handlers: [
        ...(apiUrl ? [] : apiRoutes).map((route) => ({
          handler: './src/server/api.ts',
          route,
        })),
        ...(env.VERCEL
          ? []
          : [
              {
                handler: './src/server/built-pages.ts',
                middleware: true,
                route: '/**',
              },
            ]),
      ],
      plugins: ['./src/server/start.ts'],
      preset: env.VERCEL ? 'vercel' : 'bun',
      routeRules: apiUrl
        ? Object.fromEntries(
            apiRoutes.map((route) => [route, { proxy: `${apiUrl}${route}` }]),
          )
        : {},
    }),
    // Compiles the `'use workflow'` and `'use step'` functions (packages/api
    // src/workflows) and serves the routes the workflow queue calls
    // (docs/agents/events.md).
    workflow(),
    ...(uploadSourceMaps
      ? [
          posthogSourceMaps({
            host: env.NEXT_PUBLIC_POSTHOG_HOST,
            personalApiKey: env.POSTHOG_PERSONAL_API_KEY as string,
            projectId: env.POSTHOG_ENV_ID,
          }),
        ]
      : []),
  ],
  resolve: {
    alias: [
      { find: '~', replacement: resolve(import.meta.dirname, 'src') },
      // These two packages are read by path, past their `exports`.
      {
        find: /^@seawatts\/(analytics|stripe)\/(.*)$/,
        replacement: resolve(import.meta.dirname, '../../packages/$1/src/$2'),
      },
    ],
  },
  server: { port: Number(env.PORT ?? 3000) },
});
