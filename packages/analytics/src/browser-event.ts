'use client';

import {
  type ProductEventName,
  type ProductEventProperties,
  productEventProperties,
} from './product-events';

// UI-only moments (opened, copied, switched tab): things no API call
// records. Same catalog and the same property rules as server events.
// The host's own script sends them, page speed with them; the app loads it
// (apps/web-app/src/components/browser-events.tsx) where the host has one.

type HostScript = {
  identify: (person: string | undefined) => void;
  track: (
    name: string,
    properties: Record<string, boolean | number | string>,
  ) => void;
};
declare global {
  interface Window {
    seacloud?: HostScript;
  }
}

export const browserEventsScript = '/_seacloud/events.js';

/** Events from before the script is there; without one they go nowhere. */
const mostWaiting = 50;
let waiting: Parameters<HostScript['track']>[] = [];
let person: string | undefined;

export function captureBrowserEvent<Name extends ProductEventName>(
  event: Name,
  properties?: ProductEventProperties<Name>,
) {
  try {
    const sent = {
      ...productEventProperties(event, properties),
      path: location.pathname,
      surface: 'web',
    };
    if (window.seacloud) window.seacloud.track(event, sent);
    else if (waiting.length < mostWaiting) waiting.push([event, sent]);
  } catch {
    // Analytics never breaks the screen.
  }
}

/** Who is signed in, as signed by the server (`auth.eventsPerson`), or nobody. */
export function identifyBrowser(signed: string | undefined) {
  person = signed;
  window.seacloud?.identify(person);
}

/** The script has loaded: hand it what waited. */
export function browserEventsReady() {
  const events = waiting;
  waiting = [];
  window.seacloud?.identify(person);
  for (const event of events) window.seacloud?.track(...event);
}
