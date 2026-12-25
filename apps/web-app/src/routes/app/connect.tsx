import { createFileRoute } from '@tanstack/react-router';
import { ConnectApp } from '~/components/app/connect/connect-app';

// The consent page for an AI app that connects over OAuth, such as Claude
// (packages/api services/connected-apps.ts). The app sends the person here
// with its request in the query; this frame renders at once and the card
// reads the request through oRPC.
export const Route = createFileRoute('/app/connect')({
  component: ConnectPage,
});

function ConnectPage() {
  return (
    <main className="container mx-auto grid min-h-screen place-items-center px-4 py-8">
      <div className="flex w-full max-w-md flex-col items-center gap-8">
        <ConnectApp />
      </div>
    </main>
  );
}
