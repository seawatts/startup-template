'use client';

import { useORPC } from '@seawatts/api/react/react';
import { useActiveOrganization } from '@seawatts/auth/client';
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
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { OrgSelectorProvider } from '../../auth-code/_components/org-selector';

const fields = [
  'client_id',
  'code_challenge',
  'code_challenge_method',
  'redirect_uri',
  'resource',
  'response_type',
  'scope',
  'state',
] as const;

/** The app's request, as it came in the address. */
function useAppRequest() {
  const params = useSearchParams();
  const request: Record<string, string> = {};
  for (const field of fields) {
    const value = params.get(field);
    if (value !== null) request[field] = value;
  }
  return request as {
    client_id: string;
    redirect_uri: string;
    response_type: string;
  } & Partial<Record<(typeof fields)[number], string>>;
}

export function ConnectAppSkeleton() {
  return (
    <Card className="w-full">
      <CardHeader className="space-y-2">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-3/4" />
      </CardHeader>
      <CardContent>
        <Skeleton className="h-9 w-full" />
      </CardContent>
      <CardFooter>
        <Skeleton className="h-9 w-24" />
      </CardFooter>
    </Card>
  );
}

export function ConnectApp() {
  const api = useORPC();
  const input = useAppRequest();
  const asked = useQuery({
    ...api.connectedApps.read.queryOptions({ input }),
    retry: false,
  });
  const { data: organization } = useActiveOrganization();
  const [chosen, setChosen] = useState<string | null>(null);
  const allow = useMutation(
    api.connectedApps.allow.mutationOptions({
      onSuccess: ({ redirectTo }) => {
        window.location.href = redirectTo;
      },
    }),
  );

  if (asked.isPending) return <ConnectAppSkeleton />;
  if (asked.isError)
    return (
      <Card className="w-full">
        <CardHeader>
          <CardTitle>
            <h1>This request can't be used</h1>
          </CardTitle>
          <CardDescription>{asked.error.message}</CardDescription>
        </CardHeader>
      </Card>
    );

  const { backTo, name, refuseTo } = asked.data;
  const orgName = organization?.name ?? 'your organization';
  return (
    <Card className="w-full">
      <CardHeader className="space-y-2">
        <CardTitle className="text-balance">
          <h1>Connect {name}</h1>
        </CardTitle>
        <CardDescription className="text-pretty">
          {name} will read and change {orgName} as you, with the same access an
          API key has. Turn it off at any time on the API keys page.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        <OrgSelectorProvider onSelect={setChosen} />
        {allow.isError && (
          <p className="text-sm text-destructive" role="alert">
            {allow.error.message}
          </p>
        )}
      </CardContent>
      <CardFooter className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          You'll go back to <span className="font-medium">{backTo}</span>.
        </p>
        <div className="flex items-center justify-end gap-4">
          <a
            className="text-sm text-muted-foreground underline-offset-4 hover:underline"
            href={refuseTo}
          >
            Not now
          </a>
          <Button
            disabled={!chosen || allow.isPending}
            onClick={() => allow.mutate(input)}
          >
            {allow.isPending ? 'Connecting…' : 'Allow'}
          </Button>
        </div>
      </CardFooter>
    </Card>
  );
}
