'use client';

import {
  browserEventsReady,
  browserEventsScript,
  captureBrowserEvent,
  identifyBrowser,
} from '@seawatts/analytics/browser-event';
import { useORPC } from '@seawatts/api/react/react';
import { useQuery } from '@tanstack/react-query';
import { usePathname } from 'next/navigation';
import Script from 'next/script';
import { useEffect } from 'react';

/** Page views, page speed and UI-only events, where the host collects them
 * (docs/agents/observability.md). */
export function BrowserEvents() {
  const api = useORPC();
  const pathname = usePathname();
  const { data } = useQuery(
    api.auth.eventsPerson.queryOptions({
      staleTime: Number.POSITIVE_INFINITY,
    }),
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: once per page
  useEffect(() => captureBrowserEvent('page_viewed'), [pathname]);

  useEffect(() => {
    if (data?.person) identifyBrowser(data.person);
  }, [data?.person]);

  if (!data?.collected) return null;
  return <Script onLoad={browserEventsReady} src={browserEventsScript} />;
}
