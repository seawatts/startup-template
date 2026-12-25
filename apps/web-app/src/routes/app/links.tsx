import { createFileRoute } from '@tanstack/react-router';
import { CreateLinkForm } from '~/components/app/links/create-link-form';
import { LinksList } from '~/components/app/links/links-list';

export const Route = createFileRoute('/app/links')({
  component: LinksPage,
});

// The example area's page, a static frame: the heading renders at once, and
// each part below reads and writes through oRPC from the browser with its
// own loading state (docs/agents/api.md).
function LinksPage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold">Links</h1>
        <p className="text-sm text-muted-foreground">
          Short links your team can share. Turn one off to stop it working.
        </p>
      </div>
      <CreateLinkForm />
      <LinksList />
    </div>
  );
}
