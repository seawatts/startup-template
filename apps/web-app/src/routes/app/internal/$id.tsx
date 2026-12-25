import { Link } from '@seawatts/ui/custom/link';
import { IconChevronLeft } from '@tabler/icons-react';
import { createFileRoute } from '@tanstack/react-router';
import { Organization } from '~/components/app/internal/organization';

export const Route = createFileRoute('/app/internal/$id')({
  component: InternalOrganizationPage,
  head: () => ({ meta: [{ title: 'Organization · Internal' }] }),
});

function InternalOrganizationPage() {
  const { id } = Route.useParams();
  return (
    <div className="space-y-6">
      <Link
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        href="/app/internal"
      >
        <IconChevronLeft className="size-4" />
        Internal
      </Link>
      <Organization id={id} />
    </div>
  );
}
