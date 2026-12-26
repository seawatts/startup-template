'use client';

import { useORPC } from '@seawatts/api/react/react';
import { signOut, useSession } from '@seawatts/auth/client';
import { Button } from '@seawatts/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@seawatts/ui/card';
import { Skeleton } from '@seawatts/ui/skeleton';
import { useMutation, useQuery } from '@tanstack/react-query';

export function Invitation({ id }: { id: string }) {
  const api = useORPC();
  const { data: session } = useSession();
  const { data, error, isPending } = useQuery({
    ...api.orgMembers.invitation.queryOptions({ input: { id } }),
    retry: false,
  });
  const accept = useMutation(
    api.orgMembers.acceptInvitation.mutationOptions({
      onSuccess: async ({ organizationId }) => {
        // Refreshes the session cookie, which remembers the organization.
        await fetch('/api/auth/organization/set-active', {
          body: JSON.stringify({ organizationId }),
          headers: { 'Content-Type': 'application/json' },
          method: 'POST',
        });
        // Everything on the page belonged to another organization or none.
        window.location.assign('/app/dashboard');
      },
    }),
  );
  const joining = accept.isPending || accept.isSuccess;

  const switchAccount = async () => {
    await signOut();
    const back = new URLSearchParams({ callbackUrl: `/app/invitation/${id}` });
    window.location.assign(`/sign-in?${back}`);
  };

  if (isPending)
    return (
      <Card className="mx-auto mt-8 w-full max-w-md">
        <CardHeader className="space-y-2">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-4 w-full" />
        </CardHeader>
        <CardFooter>
          <Skeleton className="h-9 w-24" />
        </CardFooter>
      </Card>
    );
  return (
    <Card className="mx-auto mt-8 w-full max-w-md">
      <CardHeader className="space-y-2">
        <CardTitle className="text-balance">
          <h1>
            {error
              ? "This invitation can't be used"
              : `Join ${data.organization}`}
          </h1>
        </CardTitle>
        <CardDescription className="text-pretty">
          {error
            ? error.message
            : `${data.inviter} invited you as ${data.role === 'admin' ? 'an admin' : 'a member'}.`}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        {session?.user && (
          <p className="break-words text-muted-foreground">
            Signed in as {session.user.email}
          </p>
        )}
        {accept.isError && (
          <p className="text-destructive" role="alert">
            {accept.error.message}
          </p>
        )}
      </CardContent>
      <CardFooter>
        {error ? (
          <Button onClick={switchAccount} variant="outline">
            Use another account
          </Button>
        ) : (
          <Button disabled={joining} onClick={() => accept.mutate({ id })}>
            {joining ? 'Joining…' : 'Join'}
          </Button>
        )}
      </CardFooter>
    </Card>
  );
}
