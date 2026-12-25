import {
  useLocation,
  useRouter as useTanstackRouter,
} from '@tanstack/react-router';
import { useMemo } from 'react';

// next/navigation for the comparison.
export const usePathname = () => useLocation({ select: (l) => l.pathname });

export const useSearchParams = () => {
  const search = useLocation({ select: (l) => l.searchStr });
  return useMemo(() => new URLSearchParams(search), [search]);
};

export const useRouter = () => {
  const router = useTanstackRouter();
  return useMemo(
    () => ({
      back: () => router.history.back(),
      prefetch: (href: string) => void router.preloadRoute({ to: href }),
      push: (href: string) => void router.navigate({ href }),
      refresh: () => void router.invalidate(),
      replace: (href: string) => void router.navigate({ href, replace: true }),
    }),
    [router],
  );
};
