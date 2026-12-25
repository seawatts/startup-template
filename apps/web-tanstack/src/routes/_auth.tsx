import { createFileRoute, Outlet, redirect } from '@tanstack/react-router';
import AuthLayout from '~/app/(auth)/layout';
import { readAppSession } from '../lib/session';

// Sign-in and sign-up: someone already signed in goes to the app.
export const Route = createFileRoute('/_auth')({
  beforeLoad: async () => {
    const session = await readAppSession();
    if (session.signedIn) throw redirect({ href: '/app' });
  },
  component: () => (
    <AuthLayout>
      <Outlet />
    </AuthLayout>
  ),
});
