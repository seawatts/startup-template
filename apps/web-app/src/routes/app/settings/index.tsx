import { createFileRoute, redirect } from '@tanstack/react-router';

export const Route = createFileRoute('/app/settings/')({
  beforeLoad: () => {
    throw redirect({ href: '/app/settings/organization' });
  },
});
