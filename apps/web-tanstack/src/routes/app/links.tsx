import { createFileRoute } from '@tanstack/react-router';
import { CreateLinkForm } from '~/app/(app)/app/links/_components/create-link-form';
import { LinksList } from '~/app/(app)/app/links/_components/links-list';

// The same frame as apps/web-app's links page: the heading renders at once
// and each part reads through oRPC from the browser.
export const Route = createFileRoute('/app/links')({ component: LinksPage });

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
