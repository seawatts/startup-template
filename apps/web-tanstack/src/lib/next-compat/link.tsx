import { Link as RouterLink } from '@tanstack/react-router';
import { type AnchorHTMLAttributes, forwardRef } from 'react';

type Props = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> & {
  href: string | { pathname?: string };
  prefetch?: boolean | null;
  replace?: boolean;
  scroll?: boolean;
};

// next/link for the comparison: in-app paths go through the router (typed
// routes are skipped here because the shared components pass plain
// strings), everything else is a plain anchor.
const Link = forwardRef<HTMLAnchorElement, Props>(function Link(
  { href, prefetch: _prefetch, replace, scroll: _scroll, ...rest },
  ref,
) {
  const to = typeof href === 'string' ? href : (href.pathname ?? '/');
  if (!to.startsWith('/') || to.startsWith('//'))
    return <a href={to} ref={ref} {...rest} />;
  return (
    <RouterLink
      preload="intent"
      ref={ref}
      replace={replace}
      to={to}
      {...rest}
    />
  );
});

export default Link;
