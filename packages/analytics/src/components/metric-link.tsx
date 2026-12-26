'use client';

import type { LinkProps } from 'next/link';
import NextLink from 'next/link';
import { captureBrowserEvent } from '../browser-event';

export interface MetricLinkProps extends LinkProps {
  /** Which control this is, a fixed name: `usage_card_upgrade_clicked`. */
  metric: string;
  /** Where on the page it is, a fixed name. */
  location?: string;
  /** Optional children to render */
  children: React.ReactNode;
  /** Optional className for styling */
  className?: string;
}

/**
 * A Link component that automatically records an event when clicked.
 * Extends Next.js Link with analytics capabilities.
 */
export const MetricLink = ({
  metric,
  location,
  children,
  className,
  ref,
  ...linkProps
}: MetricLinkProps & { ref?: React.Ref<HTMLAnchorElement> }) => {
  const handleClick = () => {
    captureBrowserEvent('control_clicked', { control: metric, location });
  };

  return (
    <NextLink
      className={className}
      onClick={handleClick}
      ref={ref}
      {...linkProps}
    >
      {children}
    </NextLink>
  );
};

MetricLink.displayName = 'MetricLink';
