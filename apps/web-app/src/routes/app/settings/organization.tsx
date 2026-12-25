import { createFileRoute } from '@tanstack/react-router';
import { OrganizationSettings } from '~/components/app/settings/organization/organization-settings';

export const Route = createFileRoute('/app/settings/organization')({
  component: OrganizationSettingsPage,
});

function OrganizationSettingsPage() {
  return (
    <div className="flex-1 xl:max-w-1/2">
      <OrganizationSettings />
    </div>
  );
}
