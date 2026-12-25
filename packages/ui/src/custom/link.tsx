import { Link as RouterLink } from '@tanstack/react-router';
import type { AnchorHTMLAttributes, Ref } from 'react';

export type LinkProps = Omit<
  AnchorHTMLAttributes<HTMLAnchorElement>,
  'href'
> & {
  href: string;
  ref?: Ref<HTMLAnchorElement>;
  /** Replaces the current history entry instead of adding one. */
  replace?: boolean;
};

/**
 * A link by address. A page of this app opens through the router, and its
 * code loads when the pointer or focus reaches the link; any other address
 * (another site, an /api file, a #section on this page) is a plain anchor.
 */
export function Link({ href, replace, ...rest }: LinkProps) {
  if (!/^\/(?!\/|api\/)/.test(href)) return <a href={href} {...rest} />;
  const url = new URL(href, 'http://app');
  return (
    <RouterLink
      // Only the exact page is "current", so a logo link to / is not
      // current everywhere.
      activeOptions={{ exact: true, includeSearch: false }}
      activeProps={{}}
      hash={url.hash.slice(1) || undefined}
      preload="intent"
      replace={replace}
      search={Object.fromEntries(url.searchParams) as never}
      to={url.pathname as string}
      {...rest}
    />
  );
}
