'use client';

import { MetricButton } from '@seawatts/analytics/components';
import { useORPC } from '@seawatts/api/react/react';
import { Card, CardContent, CardHeader, CardTitle } from '@seawatts/ui/card';
import { toast } from '@seawatts/ui/sonner';
import { IconCheck, IconLink } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useAppUrl } from '~/lib/use-app-url';

/** Open invitations, each with its link: the way to invite without email. */
export function PendingInvitations() {
  const api = useORPC();
  const appUrl = useAppUrl();
  const queryClient = useQueryClient();
  // Only admins may read these; for anyone else the card stays away.
  const { data: invitations } = useQuery({
    ...api.orgMembers.invitations.queryOptions(),
    retry: false,
  });
  const revoke = useMutation(
    api.orgMembers.revokeInvitation.mutationOptions({
      onError: (error) =>
        toast.error('Failed to revoke invitation', {
          description: error.message,
        }),
      onSettled: () =>
        queryClient.invalidateQueries({
          queryKey: api.orgMembers.invitations.key(),
        }),
    }),
  );
  if (!invitations?.length) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Pending Invitations</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="divide-y">
          {invitations.map((invitation) => (
            <li
              className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
              key={invitation.id}
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">
                  {invitation.email}
                </p>
                <p className="text-xs text-muted-foreground">
                  <span className="capitalize">{invitation.role}</span> · ends{' '}
                  {invitation.expiresAt.toLocaleDateString()}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <CopyLink url={`${appUrl}/app/invitation/${invitation.id}`} />
                <MetricButton
                  disabled={revoke.isPending}
                  location="invite_members_section"
                  metric="invite_members_section_revoke_clicked"
                  onClick={() => revoke.mutate({ id: invitation.id })}
                  size="sm"
                  variant="ghost"
                >
                  Revoke
                </MetricButton>
              </div>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function CopyLink({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Copying failed. The link is:', { description: url });
    }
  };
  return (
    <MetricButton
      location="invite_members_section"
      metric="invite_members_section_link_copied"
      onClick={copy}
      size="sm"
      variant="secondary"
    >
      {copied ? <IconCheck /> : <IconLink />}
      {copied ? 'Copied' : 'Copy link'}
    </MetricButton>
  );
}
