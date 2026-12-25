import { createFileRoute } from '@tanstack/react-router';
import { ApiKeysTable } from '~/components/app/api-keys/api-keys-table';
import { CreateApiKeyDialog } from '~/components/app/api-keys/create-api-key-dialog';

export const Route = createFileRoute('/app/api-keys')({
  component: ApiKeysPage,
});

// The heading renders at once; the table reads the keys through oRPC on the
// client and shows its own skeleton while it waits.
function ApiKeysPage() {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="space-y-2">
          <div className="text-2xl font-bold">API Keys</div>
          <div className="text-sm text-muted-foreground">
            Create an API key to use seawatts in your applications.
          </div>
        </div>
        <CreateApiKeyDialog />
      </div>

      <ApiKeysTable />
    </div>
  );
}
