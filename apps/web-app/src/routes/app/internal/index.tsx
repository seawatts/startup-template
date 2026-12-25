import { createFileRoute } from '@tanstack/react-router';
import { Console } from '~/components/app/internal/console';

export const Route = createFileRoute('/app/internal/')({
  component: InternalPage,
  head: () => ({ meta: [{ title: 'Internal' }] }),
});

function InternalPage() {
  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold">Internal</h1>
        <p className="text-sm text-muted-foreground">
          Every organization using the product. Only operators see this.
        </p>
      </div>
      <Console />
    </div>
  );
}
