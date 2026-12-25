'use client';

import { Link, type LinkProps } from '@seawatts/ui/custom/link';
import posthog from 'posthog-js';

export interface MetricLinkProps extends LinkProps {
  /** The metric name to track in PostHog */
  metric: string;
  /** Optional properties to include with the metric */
  properties?: Record<string, unknown>;
  /** Optional children to render */
  children: React.ReactNode;
  /** Optional className for styling */
  className?: string;
}

/**
 * A Link component that automatically tracks metrics in PostHog when clicked.
 * The app's link (packages/ui custom/link.tsx) with analytics.
 */
export const MetricLink = ({
  metric,
  properties = {},
  children,
  className,
  ref,
  ...linkProps
}: MetricLinkProps & { ref?: React.Ref<HTMLAnchorElement> }) => {
  const handleClick = () => {
    // Track the metric in PostHog
    posthog.capture(metric, properties);
  };

  return (
    <Link className={className} onClick={handleClick} ref={ref} {...linkProps}>
      {children}
    </Link>
  );
};

MetricLink.displayName = 'MetricLink';
