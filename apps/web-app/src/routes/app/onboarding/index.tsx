import { createFileRoute, redirect } from '@tanstack/react-router';
import { z } from 'zod';
import { OnboardingForm } from '~/components/app/onboarding/onboarding-form';
import { readAppSession } from '~/lib/session';

export const Route = createFileRoute('/app/onboarding/')({
  beforeLoad: async ({ search }) => {
    // Asked again, not the kept answer: the person may just have made one.
    const { hasOrganization } = await readAppSession();
    if (hasOrganization) throw redirect({ href: '/app/dashboard' });
    if (search.orgName) throw redirect({ href: '/app/webhooks/create' });
  },
  component: OnboardingPage,
  validateSearch: z.object({
    orgName: z.string().optional(),
    redirectTo: z.string().optional(),
    source: z.string().optional(),
  }),
});

function OnboardingPage() {
  const { redirectTo, source } = Route.useSearch();
  return (
    <div className="container mx-auto max-w-2xl py-8">
      <OnboardingForm redirectTo={redirectTo} source={source} />
    </div>
  );
}
