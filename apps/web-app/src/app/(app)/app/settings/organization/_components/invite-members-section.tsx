'use client';

import { MetricButton, MetricLink } from '@seawatts/analytics/components';
import { useORPC } from '@seawatts/api/react/react';
import { useActiveOrganization } from '@seawatts/auth/client';
import {
  Entitled,
  NotEntitled,
  useIsEntitled,
  usePaymentsOn,
} from '@seawatts/stripe/guards/client';
import { Badge } from '@seawatts/ui/badge';
import { Button } from '@seawatts/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@seawatts/ui/card';
import { Input } from '@seawatts/ui/input';
import { Label } from '@seawatts/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@seawatts/ui/select';
import { toast } from '@seawatts/ui/sonner';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { PendingInvitations } from './pending-invitations';

export function InviteMembersSection() {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'admin' | 'member'>('member');

  const { data: activeOrg } = useActiveOrganization();
  const isEntitledCheck = useIsEntitled('unlimited_developers');

  const paymentsOn = usePaymentsOn();
  const api = useORPC();
  const queryClient = useQueryClient();
  const refresh = () =>
    queryClient.invalidateQueries({
      queryKey: api.orgMembers.invitations.key(),
    });
  const invite = useMutation(
    api.orgMembers.invite.mutationOptions({ onSuccess: refresh }),
  );
  const isInviting = invite.isPending;
  const handleInvite = async () => {
    if (!email.trim()) {
      toast.error('Email is required');
      return;
    }

    if (!email.includes('@')) {
      toast.error('Please enter a valid email address');
      return;
    }

    if (!activeOrg) {
      toast.error('No organization found');
      return;
    }

    try {
      const { emailed } = await invite.mutateAsync({
        email: email.trim(),
        role,
      });
      if (emailed) toast.success(`Invitation sent to ${email}`);
      else
        toast.success('Invitation ready', {
          description: `Copy its link below and send it to ${email}.`,
        });
      setEmail('');
      setRole('member');
    } catch (error) {
      console.error('Failed to invite:', error);
      toast.error('Failed to invite', {
        description:
          error instanceof Error
            ? error.message
            : 'An unexpected error occurred',
      });
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      handleInvite();
    }
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <CardTitle>Invite Members</CardTitle>
            {paymentsOn && (
              <Badge className="text-xs" variant="secondary">
                Paid Plan Required
              </Badge>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex gap-4 justify-between">
            <div className="flex-1 gap-2 grid">
              <Label htmlFor="email">Email</Label>
              <Input
                disabled={isInviting || !isEntitledCheck}
                id="email"
                onChange={(e) => setEmail(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="jane@example.com"
                value={email}
              />
            </div>
            <div className="w-fit gap-2 grid">
              <Label htmlFor="role">Role</Label>
              <Select
                disabled={isInviting || !isEntitledCheck}
                onValueChange={(value) => setRole(value as 'admin' | 'member')}
                value={role}
              >
                <SelectTrigger id="role">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="member">Member</SelectItem>
                  <SelectItem value="admin">Admin</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <Entitled entitlement="unlimited_developers">
            <MetricButton
              disabled={isInviting || !email.trim()}
              location="invite_members_section"
              metric="invite_members_section_invite_clicked"
              onClick={handleInvite}
            >
              {isInviting ? 'Inviting...' : 'Invite'}
            </MetricButton>
          </Entitled>
          <NotEntitled entitlement="unlimited_developers">
            <Button asChild>
              <MetricLink
                href="/app/settings/billing"
                location="invite_members_section"
                metric="invite_members_section_upgrade_clicked"
              >
                Upgrade to invite members
              </MetricLink>
            </Button>
          </NotEntitled>
        </CardContent>
      </Card>

      <PendingInvitations />
    </div>
  );
}
