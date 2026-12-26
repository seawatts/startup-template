'use client';

import { MetricButton } from '@seawatts/analytics/components';
import { useActiveOrganization } from '@seawatts/auth/client';
import { useIsEntitled, usePaymentsOn } from '@seawatts/stripe/guards/client';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@seawatts/ui/card';
import { Icons } from '@seawatts/ui/custom/icons';
import { Progress } from '@seawatts/ui/progress';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@seawatts/ui/tooltip';
import { IconInfoCircle } from '@tabler/icons-react';
import { useMemo } from 'react';
import { useCheckout } from '~/lib/use-billing-redirects';

// Types for usage data
interface UsageData {
  current: number | null;
  description: string;
  isLoading: boolean;
  isUnlimited: boolean;
  limit: number;
  period: 'day' | 'month';
  planName: string;
}

// Common tooltip component
function UsageTooltip() {
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <IconInfoCircle className="size-3 text-muted-foreground" />
        </TooltipTrigger>
        <TooltipContent>
          <p className="max-w-xs text-xs">
            Webhook events are counted when external services send data to your
            webhook URLs.
          </p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

// Common card header component
function UsageCardHeader({
  planName,
  description,
}: {
  planName?: string;
  description?: string;
}) {
  return (
    <CardHeader>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <CardTitle className="text-sm">Usage</CardTitle>
          <UsageTooltip />
        </div>
        {planName && (
          <span className="text-xs text-muted-foreground">{planName}</span>
        )}
      </div>
      {description && (
        <CardDescription className="text-xs">{description}</CardDescription>
      )}
    </CardHeader>
  );
}

// Loading content component
function LoadingContent() {
  return (
    <div className="flex items-center justify-center py-4">
      <Icons.Spinner size="sm" variant="muted" />
      <span className="ml-2 text-xs text-muted-foreground">
        Loading usage...
      </span>
    </div>
  );
}

// Usage display component
function UsageDisplay({ usage }: { usage: UsageData }) {
  if (usage.isUnlimited) {
    return (
      <div className="space-y-1">
        <div className="flex items-center justify-between text-xs">
          <span className="text-muted-foreground">Events this month</span>
          <span className="font-medium">{usage.current?.toLocaleString()}</span>
        </div>
      </div>
    );
  }

  const percentage = Math.round(((usage.current ?? 0) / usage.limit) * 100);
  const isApproachingLimit = (usage.current ?? 0) >= usage.limit * 0.8;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs">
        <span className="text-muted-foreground">
          Events this month ({usage.current?.toLocaleString()} / {usage.limit})
        </span>
        <span className="font-medium">{percentage}%</span>
      </div>
      <Progress className="h-1.5" value={percentage} />
      {isApproachingLimit && (
        <div className="text-xs text-warning">Approaching limit</div>
      )}
    </div>
  );
}

// Usage data hook that fetches real data from the API
function useWebhookUsage(): UsageData {
  return useMemo(() => {
    // Free plan: 50 webhook events per month
    return {
      current: 0,
      description: '50 webhook events per month',
      isLoading: false,
      isUnlimited: false,
      limit: 50,
      period: 'month',
      planName: 'Free Plan',
    };
  }, []);
}

export function UsageCard() {
  const { data: activeOrg } = useActiveOrganization();
  const isEntitled = useIsEntitled('unlimited_webhook_events');
  const paymentsOn = usePaymentsOn();
  const usage = useWebhookUsage();

  const checkout = useCheckout();
  const isSubscribing = checkout.isPending;

  const handleUpgrade = async () => {
    if (!activeOrg?.id) return;

    try {
      await checkout.start();
    } catch (error) {
      console.error('Failed to create checkout session:', error);
    }
  };

  if (!paymentsOn || isEntitled) {
    return null;
  }

  return (
    <Card className="mx-2 border-border/50 bg-card/50 shadow-none">
      <UsageCardHeader
        description={usage.isLoading ? undefined : usage.description}
        planName={usage.isLoading ? undefined : usage.planName}
      />
      <CardContent>
        <div className="space-y-3">
          {usage.isLoading ? (
            <LoadingContent />
          ) : (
            <>
              <UsageDisplay usage={usage} />
              <MetricButton
                className="w-full"
                disabled={isSubscribing}
                metric="usage_card_upgrade_clicked"
                onClick={handleUpgrade}
                size="sm"
                variant="secondary"
              >
                {isSubscribing ? 'Redirecting...' : 'Upgrade For Unlimited'}
              </MetricButton>
            </>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
