'use client';

import { MetricButton } from '@seawatts/analytics/components';
import { useORPC } from '@seawatts/api/react/react';
import { useActiveOrganization, useSession } from '@seawatts/auth/client';
import { Card, CardContent, CardHeader, CardTitle } from '@seawatts/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@seawatts/ui/select';
import { Skeleton } from '@seawatts/ui/skeleton';
import { toast } from '@seawatts/ui/sonner';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { RemoveMemberDialog } from './remove-member-dialog';

export function OrganizationMembersSection() {
  const api = useORPC();
  const { data: session } = useSession();
  const user = session?.user;
  const { data: activeOrg } = useActiveOrganization();

  // Fetch members using orgMembers router
  const { data: members, isLoading: loading } = useQuery(
    api.orgMembers.all.queryOptions({ enabled: !!activeOrg?.id }),
  );

  // State for remove member dialog
  const [isRemoveMemberDialogOpen, setIsRemoveMemberDialogOpen] =
    useState(false);
  const [memberToRemove, setMemberToRemove] = useState<{
    id: string;
    name: string;
    email: string;
  } | null>(null);

  // A save refreshes only the members list.
  const queryClient = useQueryClient();
  const refreshMembers = () =>
    queryClient.invalidateQueries({ queryKey: api.orgMembers.all.key() });
  const removeMember = useMutation(
    api.orgMembers.remove.mutationOptions({ onSuccess: refreshMembers }),
  );
  const updateMemberRole = useMutation(
    api.orgMembers.updateRole.mutationOptions({ onSuccess: refreshMembers }),
  );

  const isRemovingMember = removeMember.isPending;
  const isUpdatingRole = updateMemberRole.isPending;

  const handleRemoveMember = async () => {
    if (!memberToRemove) return;

    try {
      await removeMember.mutateAsync({ memberId: memberToRemove.id });
      toast.success(
        `Successfully removed ${memberToRemove.name} from the organization`,
      );
      setIsRemoveMemberDialogOpen(false);
      setMemberToRemove(null);
    } catch (error) {
      toast.error('Failed to remove member', {
        description:
          error instanceof Error ? error.message : 'An error occurred',
      });
    }
  };

  const handleUpdateMemberRole = async (
    memberId: string,
    newRole: 'admin' | 'owner' | 'member',
  ) => {
    try {
      await updateMemberRole.mutateAsync({ memberId, role: newRole });
      toast.success('Member role updated successfully');
    } catch (error) {
      toast.error('Failed to update member role', {
        description:
          error instanceof Error ? error.message : 'An error occurred',
      });
    }
  };

  const openRemoveMemberDialog = (member: {
    id: string;
    user: {
      name?: string | null;
      email?: string | null;
    };
  }) => {
    setMemberToRemove({
      email: member.user.email || 'Unknown',
      id: member.id,
      name: member.user.name || member.user.email || 'Unknown',
    });
    setIsRemoveMemberDialogOpen(true);
  };

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Organization Members</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-4">
              {[1, 2, 3].map((i) => (
                <div className="flex items-center justify-between" key={i}>
                  <div className="flex items-center gap-3 border-l-2 border-secondary">
                    <Skeleton className="h-4 w-32 ml-2" />
                    <Skeleton className="h-3 w-24" />
                  </div>
                  <div className="flex items-center gap-2">
                    <Skeleton className="h-9 w-24" />
                    <Skeleton className="h-8 w-16" />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-4">
              {members?.map((member) => (
                <div
                  className="flex items-center justify-between gap-3"
                  key={member.id}
                >
                  <div className="flex min-w-0 flex-col border-l-2 border-secondary pl-2 sm:flex-row sm:items-center sm:gap-3">
                    <span className="truncate text-sm">{member.user.name}</span>
                    <span className="truncate text-xs text-muted-foreground">
                      {member.user.email}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Select
                      disabled={isUpdatingRole || member.userId === user?.id}
                      onValueChange={(value) =>
                        handleUpdateMemberRole(
                          member.id,
                          value as 'admin' | 'owner' | 'member',
                        )
                      }
                      value={member.role}
                    >
                      <SelectTrigger className="w-24">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="member">Member</SelectItem>
                        <SelectItem value="admin">Admin</SelectItem>
                        <SelectItem value="owner">Owner</SelectItem>
                      </SelectContent>
                    </Select>
                    {member.userId !== user?.id && (
                      <MetricButton
                        metric="organization_members_remove_member_clicked"
                        onClick={() => openRemoveMemberDialog(member)}
                        size="sm"
                        variant="destructive"
                      >
                        Remove
                      </MetricButton>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <RemoveMemberDialog
        isOpen={isRemoveMemberDialogOpen}
        isRemoving={isRemovingMember}
        memberToRemove={memberToRemove}
        onClose={() => setIsRemoveMemberDialogOpen(false)}
        onConfirm={handleRemoveMember}
      />
    </>
  );
}
