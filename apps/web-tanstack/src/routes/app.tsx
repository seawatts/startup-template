import { SidebarInset } from '@seawatts/ui/sidebar';
import { createFileRoute, Outlet, redirect } from '@tanstack/react-router';
import { AppSidebar } from '~/app/(app)/app/_components/app-sidebar/app-sidebar';
import { SidebarStateProvider } from '~/app/(app)/app/_components/sidebar-state-provider';
import { SiteHeader } from '~/app/(app)/app/_components/site-header';
import { readAppSession } from '../lib/session';

// The signed-in shell, the same parts as apps/web-app's (app)/app/layout.tsx.
export const Route = createFileRoute('/app')({
  beforeLoad: async ({ location }) => {
    const session = await readAppSession();
    if (!session.signedIn)
      throw redirect({
        href: `/sign-in?callbackUrl=${encodeURIComponent(location.pathname)}`,
      });
    return { sidebarOpen: session.sidebarOpen };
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
