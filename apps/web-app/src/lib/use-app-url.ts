import { useSyncExternalStore } from 'react';
import { env } from '~/env';

const never = () => () => {};

/** This app's address for showing in a page, without a slash at the end. */
export function useAppUrl() {
  const here = useSyncExternalStore(
    never,
    () => window.location.origin,
    // The server doesn't know it; the browser fills it in on arrival.
    () => '',
  );
  return env.NEXT_PUBLIC_WEBHOOK_BASE_URL || env.NEXT_PUBLIC_APP_URL || here;
}
