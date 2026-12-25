import { createFileRoute, notFound, Outlet } from '@tanstack/react-router';
import { readIsOperator } from '~/lib/session';

// Internal is for operators only. Everyone else gets the same page as an
// address that does not exist. This decides what is shown; every read behind
// these pages checks the operator again on the server.
export const Route = createFileRoute('/app/internal')({
  component: Outlet,
  loader: async () => {
    if (!(await readIsOperator())) throw notFound();
  },
  staleTime: 5 * 60_000,
});
