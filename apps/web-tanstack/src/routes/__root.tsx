import { AnalyticsProviders } from '@seawatts/analytics/providers';
import { ORPCReactProvider } from '@seawatts/api/react/react';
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

const description =
  'Production-ready monorepo template for building startups with AI-powered development workflows.';

// The same providers as apps/web-app's root layout, in the same order.
export const Route = createRootRoute({
  component: () => (
    <ThemeProvider attribute="class" defaultTheme="dark" enableSystem>
      <ORPCReactProvider baseUrl={import.meta.env.VITE_API_URL || undefined}>
        <AnalyticsProviders identifyUser>
          <BillingProvider>
            <Outlet />
            <Toaster />
          </BillingProvider>
        </AnalyticsProviders>
      </ORPCReactProvider>
    </ThemeProvider>
  ),
  head: () => ({
    links: [{ href: css, rel: 'stylesheet' }],
    meta: [
      { charSet: 'utf-8' },
      { content: 'width=device-width, initial-scale=1', name: 'viewport' },
      { title: 'AI-Powered Startup Template' },
      { content: description, name: 'description' },
      { content: 'AI-Powered Startup Template', property: 'og:title' },
      { content: description, property: 'og:description' },
      { content: 'summary_large_image', name: 'twitter:card' },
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
