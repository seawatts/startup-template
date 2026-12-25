import { createRouter } from '@tanstack/react-router';
import posthog from 'posthog-js';
import { ErrorPage } from './components/error-page';
import { NotFoundPage } from './components/not-found-page';
import { routeTree } from './routeTree.gen';

export function getRouter() {
  return createRouter({
    defaultErrorComponent: ErrorPage,
    defaultNotFoundComponent: NotFoundPage,
    defaultOnCatch: (error) => {
      posthog.captureException(error);
    },
    defaultPreload: 'intent',
    // The query as it is written: plain text values, no JSON, so an address
    // another app sends (an OAuth request) is read and kept as it came.
    parseSearch: (search) => Object.fromEntries(new URLSearchParams(search)),
    routeTree,
    scrollRestoration: true,
    stringifySearch: (search) => {
      const query = new URLSearchParams(
        Object.entries(search).flatMap(([key, value]) =>
          value === undefined || value === null ? [] : [[key, String(value)]],
        ),
      ).toString();
      return query && `?${query}`;
    },
  });
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
