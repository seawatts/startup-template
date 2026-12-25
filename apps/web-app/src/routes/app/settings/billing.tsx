import { createFileRoute } from '@tanstack/react-router';
import { BillingSettings } from '~/components/app/settings/billing/billing-settings';

export const Route = createFileRoute('/app/settings/billing')({
  component: BillingPage,
});

// A static frame: each section reads its own data through oRPC on the
// client and shows its own skeleton while it waits.
function BillingPage() {
  return <BillingSettings />;
}
