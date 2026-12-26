'use client';

import { useStripe } from '@seawatts/stripe/guards/client';
import { BillingNotifications } from './billing-notifications';
import { InvoicesSection } from './invoices-section';
import { PricingSection } from './pricing-section';
import { SubscriptionManagementSection } from './subscription-management-section';
import { SubscriptionStatusSection } from './subscription-status-section';

export function BillingSettings() {
  const { loading, payments } = useStripe();

  // Nothing links here with payments off; a saved address still might.
  if (!loading && !payments)
    return (
      <p className="text-sm text-muted-foreground">
        This app has no paid plans. Every feature is open to you.
      </p>
    );

  return (
    <div className="space-y-6">
      <BillingNotifications />

      <div className="flex flex-col gap-6">
        <div className="space-y-6 xl:w-1/2">
          <SubscriptionStatusSection />
          <SubscriptionManagementSection />
          <InvoicesSection />
        </div>
        <div>
          <PricingSection />
        </div>
      </div>
    </div>
  );
}
