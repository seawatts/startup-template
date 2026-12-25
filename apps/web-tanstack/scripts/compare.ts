// Times the same two pages in the Next app and the TanStack Start app, the
// way a person meets them: a full load in a new browser (nothing cached),
// then a repeat visit. Reports the medians and the bytes downloaded.
//
//   bun apps/web-tanstack/scripts/compare.ts
//
// Both apps must be running on the same API and database (see README.md),
// with COMPARE_COOKIE set to a session cookie from scripts/person.ts.
// COMPARE_LOADS (default 7) loads per page and profile.
import { type CDPSession, chromium, type Page } from 'playwright';

const apps = [
  { name: 'Next.js', url: process.env.NEXT_URL ?? 'http://localhost:3100' },
  {
    name: 'TanStack Start',
    url: process.env.TANSTACK_URL ?? 'http://localhost:3200',
  },
];
const pages = [
  { content: 'main h1', name: 'Home (public)', path: '/' },
  {
    content: '[data-testid=link-row]',
    name: 'Links (signed in)',
    path: '/app/links',
  },
];
// Desktop on a good connection; a mid-range phone on 4G.
const profiles = [
  {
    cpu: 1,
    down: 50_000,
    name: 'desktop',
    rtt: 40,
    viewport: { height: 900, width: 1440 },
  },
  {
    cpu: 4,
    down: 9_000,
    name: 'phone',
    rtt: 150,
    viewport: { height: 844, width: 390 },
  },
];
// COMPARE_PROFILE=phone runs one profile only.
const only = process.env.COMPARE_PROFILE;
const loads = Number(process.env.COMPARE_LOADS ?? 7);
const cookie = process.env.COMPARE_COOKIE ?? '';

declare global {
  interface Window {
    __shown?: number;
    __lcp?: number;
  }
}

function watch(selector: string) {
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) window.__lcp = entry.startTime;
  }).observe({ buffered: true, type: 'largest-contentful-paint' });
  const note = () => {
    if (window.__shown) return;
    const found = document.querySelector(selector);
    if (found?.checkVisibility() && !found.closest('[data-slot="skeleton"]'))
      window.__shown = Math.round(performance.now());
  };
  new MutationObserver(note).observe(document, {
    childList: true,
    subtree: true,
  });
  document.addEventListener('DOMContentLoaded', note);
}

type Load = Record<string, number>;
const kindOf = (type: string, url: string) =>
  url.includes('/api/')
    ? 'api'
    : ((
        {
          Document: 'html',
          Font: 'font',
          Image: 'img',
          Script: 'js',
          Stylesheet: 'css',
        } as Record<string, string>
      )[type] ?? 'other');

async function measure(
  page: Page,
  cdp: CDPSession,
  url: string,
): Promise<Load> {
  const bytes: Load = {};
  const types = new Map<string, { kind: string }>();
  const onResponse = (e: {
    requestId: string;
    type: string;
    response: { url: string };
  }) => types.set(e.requestId, { kind: kindOf(e.type, e.response.url) });
  const onDone = (e: { requestId: string; encodedDataLength: number }) => {
    const kind = types.get(e.requestId)?.kind ?? 'other';
    bytes[kind] = (bytes[kind] ?? 0) + e.encodedDataLength;
  };
  cdp.on('Network.responseReceived', onResponse);
  cdp.on('Network.loadingFinished', onDone);
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.__shown, undefined, {
    timeout: 30_000,
  });
  await page.waitForTimeout(300);
  cdp.off('Network.responseReceived', onResponse);
  cdp.off('Network.loadingFinished', onDone);
  const timing = await page.evaluate(() => {
    const nav = performance.getEntriesByType(
      'navigation',
    )[0] as PerformanceNavigationTiming;
    const fcp =
      performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0;
    return {
      fcp,
      lcp: window.__lcp ?? 0,
      load: nav.loadEventEnd,
      shown: window.__shown ?? 0,
      ttfb: nav.responseStart,
    };
  });
  const total = Object.values(bytes).reduce((a, b) => a + b, 0);
  return {
    ...timing,
    ...Object.fromEntries(
      Object.entries(bytes).map(([k, v]) => [`kb_${k}`, v / 1024]),
    ),
    kb_total: total / 1024,
  };
}

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
};

const browser = await chromium.launch();
const results: {
  app: string;
  page: string;
  profile: string;
  visit: string;
  m: Load;
}[] = [];
for (const profile of profiles.filter((p) => !only || p.name === only))
  for (const target of pages)
    for (const visit of ['first', 'repeat'])
      for (const app of apps) {
        const runs: Load[] = [];
        // Alternate warm-up: one throwaway load so neither server is cold.
        for (let i = 0; i <= loads; i++) {
          const context = await browser.newContext({
            viewport: profile.viewport,
          });
          await context.addCookies([
            { name: 'better-auth.session_token', url: app.url, value: cookie },
          ]);
          await context.addInitScript(watch, target.content);
          const page = await context.newPage();
          const cdp = await context.newCDPSession(page);
          await cdp.send('Network.enable');
          // Analytics is the same in both apps; leave it out. (Not
          // page.route: routing turns the browser cache off.)
          await cdp.send('Network.setBlockedURLs', { urls: ['*posthog.com*'] });
          if (visit === 'repeat')
            await page.goto(app.url + target.path, { waitUntil: 'load' });
          await cdp.send('Network.emulateNetworkConditions', {
            downloadThroughput: (profile.down * 1024) / 8,
            latency: profile.rtt,
            offline: false,
            uploadThroughput: (profile.down * 1024) / 8,
          });
          await cdp.send('Emulation.setCPUThrottlingRate', {
            rate: profile.cpu,
          });
          const m = await measure(page, cdp, app.url + target.path);
          if (i > 0) runs.push(m);
          await context.close();
        }
        const keys = [...new Set(runs.flatMap((r) => Object.keys(r)))];
        const m = Object.fromEntries(
          keys.map((k) => [k, median(runs.map((r) => r[k] ?? 0))]),
        );
        results.push({
          app: app.name,
          m,
          page: target.name,
          profile: profile.name,
          visit,
        });
        console.error(
          `${profile.name} ${visit} ${target.name} ${app.name}: shown ${Math.round(m.shown ?? 0)} ms, ${Math.round(m.kb_total ?? 0)} kB`,
        );
      }
await browser.close();
await Bun.write(
  process.env.COMPARE_OUT ?? 'compare-results.json',
  JSON.stringify(results, null, 2),
);
