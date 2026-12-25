import { SidebarInset } from '@seawatts/ui/sidebar';
import { createFileRoute, Outlet, redirect } from '@tanstack/react-router';
import { AppSidebar } from '~/components/app/app-sidebar/app-sidebar';
import { SidebarStateProvider } from '~/components/app/sidebar-state-provider';
import { SiteHeader } from '~/components/app/site-header';
import { readKeptSession } from '~/lib/session';

// The signed-in app. Someone who is signed out signs in first and comes
// back to the whole address, so a page that needs its query (an AI app's
// consent request) gets it back.
export const Route = createFileRoute('/app')({
  beforeLoad: async ({ location }) => {
    const session = await readKeptSession();
    if (!session.signedIn)
      throw redirect({
        href: `/sign-in?callbackUrl=${encodeURIComponent(location.href)}`,
      });
    return session;
  },
  component: AppLayout,
});

function AppLayout() {
  const { sidebarOpen } = Route.useRouteContext();
  return (
    <SidebarStateProvider defaultOpen={sidebarOpen}>
      <AppSidebar variant="inset" />
      <SidebarInset>
        <SiteHeader />
        <div className="flex flex-1 flex-col">
          <div className="@container/main flex flex-1 flex-col gap-2 p-4 md:p-6">
            <Outlet />
          </div>
        </div>
      </SidebarInset>
    </SidebarStateProvider>
  );
}
