import { Suspense } from 'react';
import { ConnectApp, ConnectAppSkeleton } from './_components/connect-app';

// The consent page for an AI app that connects over OAuth, such as Claude
// (packages/api services/connected-apps.ts). The app sends the person here
// with its request in the query; this frame renders at once and the card
// reads the request through oRPC.
export default function ConnectPage() {
  return (
    <Suspense fallback={<ConnectAppSkeleton />}>
      <ConnectApp />
    </Suspense>
  );
}
