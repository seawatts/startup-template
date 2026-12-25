import {
  createStartHandler,
  defaultStreamHandler,
} from '@tanstack/react-start/server';
import { reportPageError } from './server/report-error';

// How pages are rendered: TanStack Start's default, plus a report for each
// part of the page whose loader failed. The router shows the person the
// error page (components/error-page.tsx), so nothing else would say so.
const fetch = createStartHandler((context) => {
  for (const match of context.router.state.matches)
    if (match.status === 'error')
      void reportPageError(match.error, match.routeId);
  return defaultStreamHandler(context);
});

export default { fetch };
