import { useLocation } from '@tanstack/react-router';
import { useMemo } from 'react';

/** The address's path, without its query. */
export const usePathname = () =>
  useLocation({ select: (location) => location.pathname });

/** The address's query, for a component used on more than one page. */
export function useSearchParams() {
  const search = useLocation({ select: (location) => location.searchStr });
  return useMemo(() => new URLSearchParams(search), [search]);
}

/**
 * Where to send someone after signing in: an address inside this app, so a
 * link to the sign-in page cannot send them to another site.
 */
export const returnPath = (asked: string | null, otherwise: string) =>
  asked && /^\/(?![/\\])/.test(asked) ? asked : otherwise;
