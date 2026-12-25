import { browser } from 'wxt/browser';
import type { Deps } from './auth';

// The browser's half of the sign-in: chrome.identity opens the consent page
// in its own window and hands back the address it returns to, and the tokens
// live in the extension's local storage.
export function chromeDeps(): Deps {
  return {
    appUrl: import.meta.env.WXT_APP_URL ?? 'http://localhost:3000',
    fetch: (input, init) => fetch(input, init),
    launch: async (url) => {
      const back = await browser.identity.launchWebAuthFlow({
        interactive: true,
        url,
      });
      if (!back) throw new Error('The sign-in window closed.');
      return back;
    },
    redirectUrl: browser.identity.getRedirectURL(),
    store: {
      get: async <T>(key: string) =>
        (await browser.storage.local.get(key))[key] as T | undefined,
      remove: (key) => browser.storage.local.remove(key),
      set: (key, value) => browser.storage.local.set({ [key]: value }),
    },
  };
}
