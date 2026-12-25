import { AnalyticsProviders } from '@seawatts/analytics/providers';
import { ORPCReactProvider } from '@seawatts/api/react/react';
import { ReactScan } from '@seawatts/ui/custom/react-scan';
import { ThemeProvider } from '@seawatts/ui/custom/theme';
import { Toaster } from '@seawatts/ui/sonner';
import {
  createRootRoute,
  HeadContent,
  Outlet,
  Scripts,
} from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { BillingProvider } from '~/components/billing-provider';
import css from '../styles.css?url';

const title = 'AI-Powered Startup Template';
const description =
  'Production-ready monorepo template for building startups with AI-powered development workflows.';

export const Route = createRootRoute({
  component: App,
  // What every page starts from; a page's own `head` replaces these by name
  // (lib/marketing/seo.ts).
  head: () => ({
    links: [
      { href: css, rel: 'stylesheet' },
      { href: '/favicon.ico', rel: 'icon', sizes: '48x48' },
      { href: '/favicon-32x32.png', rel: 'icon', sizes: '32x32' },
      { href: '/apple-touch-icon.png', rel: 'apple-touch-icon' },
    ],
    meta: [
      { charSet: 'utf-8' },
      { content: 'width=device-width, initial-scale=1', name: 'viewport' },
      { title },
      { content: description, name: 'description' },
      { content: 'Startup Template', property: 'og:site_name' },
      { content: title, property: 'og:title' },
      { content: description, property: 'og:description' },
      { content: 'summary_large_image', name: 'twitter:card' },
      { content: '@seawatts', name: 'twitter:creator' },
      { content: '@seawatts', name: 'twitter:site' },
      {
        content: 'white',
        media: '(prefers-color-scheme: light)',
        name: 'theme-color',
      },
      {
        content: 'black',
        media: '(prefers-color-scheme: dark)',
        name: 'theme-color',
      },
    ],
  }),
  shellComponent: Document,
});

function App() {
  return (
    <ThemeProvider attribute="class" defaultTheme="dark" enableSystem>
      {import.meta.env.DEV && <ReactScan />}
      <ORPCReactProvider>
        <AnalyticsProviders identifyUser>
          <BillingProvider>
            <Outlet />
            <Toaster />
          </BillingProvider>
        </AnalyticsProviders>
      </ORPCReactProvider>
    </ThemeProvider>
  );
}

function Document({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body className="bg-background text-foreground relative min-h-screen font-sans antialiased">
        {children}
        <Scripts />
      </body>
    </html>
  );
}
