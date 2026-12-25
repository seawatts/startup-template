import { createFileRoute } from '@tanstack/react-router';
import { ChartAreaInteractive } from '~/components/app/dashboard/chart-area-interactive';
import { RecentEventsTable } from '~/components/app/dashboard/recent-events-table';
import { SectionCards } from '~/components/app/dashboard/section-cards';

export const Route = createFileRoute('/app/dashboard')({
  component: Page,
});

// Each part reads its own data through oRPC on the client.
function Page() {
  return (
    <div className="flex flex-col gap-4 md:gap-6">
      <SectionCards />
      <ChartAreaInteractive />
      <RecentEventsTable />
    </div>
  );
}
