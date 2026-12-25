import { createFileRoute, redirect } from '@tanstack/react-router';
import { z } from 'zod';
import { LocalDevelopmentSetup } from '~/app/(app)/app/onboarding/local-setup/_components/local-development-setup';

export const Route = createFileRoute('/app/onboarding/local-setup')({
  beforeLoad: ({ search }) => {
    if (!search.orgName || !search.webhookName)
      throw redirect({ href: '/app/onboarding' });
  },
  component: LocalSetupPage,
  validateSearch: z.object({
    orgName: z.string().optional(),
    redirectTo: z.string().optional(),
    source: z.string().optional(),
    webhookName: z.string().optional(),
  }),
});

function LocalSetupPage() {
  const { orgName, redirectTo, source, webhookName } = Route.useSearch();
  if (!orgName || !webhookName) return null;
  return (
    <div className="container mx-auto max-w-4xl py-8">
      <LocalDevelopmentSetup
        orgName={orgName}
        redirectTo={redirectTo}
        source={source}
        webhookName={webhookName}
      />
    </div>
  );
}
