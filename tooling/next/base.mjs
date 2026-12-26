import withBundleAnalyzer from '@next/bundle-analyzer';

/** @type {import('next').NextConfig} */
const nextConfig = {
  // dynamicIO: true,
  // Note: eslint configuration is no longer supported in next.config.ts
  // Use next lint options or .eslintrc instead
  enablePrerenderSourceMaps: true,
  experimental: {
    // Forward browser logs to the terminal for easier debugging
    browserDebugInfoInTerminal: true,

    // Enable support for `global-not-found`, which allows you to more easily define a global 404 page.
    globalNotFound: true,
    scrollRestoration: true,
    // turbopackPersistentCaching: true,
    useCache: true,
  },
  images: {
    remotePatterns: [
      { hostname: 'images.unsplash.com' },
      { hostname: 'gravatar.com' },
      { hostname: 'avatars.githubusercontent.com' },
      { hostname: 'cloudflare-ipfs.com' },
      { hostname: 'lh3.googleusercontent.com' },
      { hostname: 'media.licdn.com' },
      { hostname: 'img.clerk.com' },
      { hostname: 'image.tmdb.org' },
      { hostname: 'picsum.photos' },
      { hostname: 'seawatts.sh' },
      { hostname: 'randomuser.me' },
      { hostname: 'cdn.brandfetch.io' },
    ],
  },
  logging: {
    fetches: {
      fullUrl: false,
    },
  },
  poweredByHeader: false,
  // compiler: {
  // removeConsole: true,
  // },
  reactStrictMode: true,
  transpilePackages: [
    '@seawatts/analytics',
    '@seawatts/api',
    '@seawatts/auth',
    '@seawatts/db',
    '@seawatts/email',
    '@seawatts/id',
    '@seawatts/ui',
    '@seawatts/logger',
    '@seawatts/stripe',
    '@seawatts/zustand',
  ],
  turbopack: {
    // Set the workspace root to silence the lockfile warning
    root: '../..',
  },
  typescript: { ignoreBuildErrors: true },
};

const withPlugins = [
  process.env.WITH_BUNDLE_ANALYZER === 'true'
    ? withBundleAnalyzer({ enabled: true })
    : null,
].filter((plugin) => plugin !== null);

const configWithPlugins = withPlugins.reduce(
  (acc, plugin) => plugin(acc),
  nextConfig,
);

export default configWithPlugins;
