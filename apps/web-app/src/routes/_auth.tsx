import { createFileRoute, Outlet, redirect } from '@tanstack/react-router';
import { readAppSession } from '~/lib/session';

// Sign-in and sign-up: someone already signed in goes to the app.
export const Route = createFileRoute('/_auth')({
  beforeLoad: async () => {
    const session = await readAppSession();
    if (session.signedIn) throw redirect({ href: '/app' });
  },
  component: AuthLayout,
});

function AuthLayout() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-background via-background to-muted/20">
      <div className="w-full max-w-md px-4">
        <Outlet />
      </div>
    </div>
  );
}
