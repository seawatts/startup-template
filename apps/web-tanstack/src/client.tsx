// The browser entry: TanStack Start's default, after the same PostHog
// start-up the Next app runs from instrumentation-client.ts.
import '~/instrumentation-client';
import { StartClient } from '@tanstack/react-start/client';
import { StrictMode, startTransition } from 'react';
import { hydrateRoot } from 'react-dom/client';

startTransition(() => {
  hydrateRoot(
    document,
    <StrictMode>
      <StartClient />
    </StrictMode>,
  );
});
