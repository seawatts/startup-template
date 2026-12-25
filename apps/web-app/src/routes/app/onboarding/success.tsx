import { createFileRoute } from '@tanstack/react-router';
import { OnboardingSuccessContent } from '~/components/app/onboarding/success/onboarding-success-content';

export const Route = createFileRoute('/app/onboarding/success')({
  component: OnboardingSuccessContent,
});
