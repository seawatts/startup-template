import { ORPCError } from '@orpc/server';
import {
  Invitations,
  OrgMembers,
  Orgs,
} from '@seawatts/db/schema/organizations';
import { Users } from '@seawatts/db/schema/users';
import { paymentsOn } from '@seawatts/stripe/payments';
import { and, asc, eq, gt } from 'drizzle-orm';
import { z } from 'zod';
import type { Context } from '../context';
import { protectedProcedure } from '../orpc';
import { emailInvitation } from '../services/invitation-email';
import { activeAdmin, membership } from '../services/org-role';

// Membership changes go through Better Auth's organization API, which owns
// invitations and its own hooks. It reads the session cookie itself, so
// these writes are session-only (operations.ts) and load the full auth
// instance only when one runs.
export const betterAuth = () =>
  import('@seawatts/auth/server').then((module) => module.auth.api);

async function memberOf(ctx: Context, organizationId: string, id: string) {
  const [member] = await ctx.authDb
    .select()
    .from(OrgMembers)
    .where(
      and(eq(OrgMembers.id, id), eq(OrgMembers.organizationId, organizationId)),
    )
    .limit(1);
  if (!member)
    throw new ORPCError('NOT_FOUND', { message: 'Member not found.' });
  return member;
}

const open = () =>
  and(eq(Invitations.status, 'pending'), gt(Invitations.expiresAt, new Date()));

// An invitation is for the person whose address it names, so its link alone
// lets nobody else in, and says nothing to them.
async function myInvitation(ctx: Context, id: string) {
  const [found] = await ctx.authDb
    .select({
      email: Invitations.email,
      id: Invitations.id,
      inviter: Users.name,
      organization: Orgs.name,
      organizationId: Orgs.id,
      role: Invitations.role,
    })
    .from(Invitations)
    .innerJoin(Orgs, eq(Orgs.id, Invitations.organizationId))
    .innerJoin(Users, eq(Users.id, Invitations.inviterId))
    .where(and(eq(Invitations.id, id), open()))
    .limit(1);
  if (!found || found.email.toLowerCase() !== ctx.user?.email.toLowerCase())
    throw new ORPCError('NOT_FOUND', {
      message:
        'It was used, ended, or is for another email address. Sign in with the address it was made for, or ask for a new one.',
    });
  return found;
}

// Asked only with payments on: whether the organization's plan has teammates.
async function canInvite(ctx: Context, organizationId: string) {
  const { customerEntitlements } = await import(
    '@seawatts/stripe/guards/entitlements-server'
  );
  const [org] = await ctx.authDb
    .select({ customerId: Orgs.stripeCustomerId })
    .from(Orgs)
    .where(eq(Orgs.id, organizationId))
    .limit(1);
  return org?.customerId
    ? (await customerEntitlements(org.customerId)).unlimited_developers
    : false;
}

const byId = z.object({ id: z.string().min(1).max(128) });

export const orgMembersRouter = {
  acceptInvitation: protectedProcedure
    .input(byId)
    .handler(async ({ context: ctx, input }) => {
      const { organizationId } = await myInvitation(ctx, input.id);
      await (await betterAuth()).acceptInvitation({
        body: { invitationId: input.id },
        headers: ctx.headers,
      });
      return { organizationId };
    }),

  all: protectedProcedure
    .route({ method: 'GET' })
    .handler(async ({ context: ctx }) => {
      if (!ctx.auth.orgId)
        throw new ORPCError('BAD_REQUEST', {
          message: 'Organization ID is required',
        });
      // Fetch all org members for the current org, including user info
      const rows = await ctx.authDb
        .select({ member: OrgMembers, user: Users })
        .from(OrgMembers)
        .innerJoin(Users, eq(Users.id, OrgMembers.userId))
        .where(eq(OrgMembers.organizationId, ctx.auth.orgId));
      return rows.map(({ member, user }) => ({ ...member, user }));
    }),

  // One invitation, for the person it was made for.
  invitation: protectedProcedure
    .input(byId)
    .route({ method: 'GET' })
    .handler(async ({ context: ctx, input }) => {
      const { inviter, organization, role } = await myInvitation(ctx, input.id);
      return { inviter, organization, role };
    }),

  // The active organization's open invitations.
  invitations: protectedProcedure
    .route({ method: 'GET' })
    .handler(async ({ context: ctx }) => {
      const { organizationId } = await activeAdmin(ctx, 'see invitations');
      return ctx.authDb
        .select({
          email: Invitations.email,
          expiresAt: Invitations.expiresAt,
          id: Invitations.id,
          role: Invitations.role,
        })
        .from(Invitations)
        .where(and(eq(Invitations.organizationId, organizationId), open()))
        .orderBy(asc(Invitations.createdAt));
    }),

  invite: protectedProcedure
    .input(
      z.object({
        email: z.string().email('Enter a valid email address.'),
        role: z.enum(['admin', 'member']).default('member'),
      }),
    )
    .handler(async ({ context: ctx, input }) => {
      const { organizationId } = await activeAdmin(ctx, 'invite members');
      if (paymentsOn() && !(await canInvite(ctx, organizationId)))
        throw new ORPCError('FORBIDDEN', {
          message: 'Inviting teammates needs a paid plan.',
        });
      const { id } = await (await betterAuth()).createInvitation({
        body: { email: input.email, organizationId, role: input.role },
        headers: ctx.headers,
      });
      // Without email, or when it fails, the inviter sends the link.
      const emailed = await emailInvitation(ctx, { id, to: input.email });
      return { emailed, id };
    }),

  leave: protectedProcedure
    .input(z.object({ organizationId: z.string().min(1) }))
    .handler(async ({ context: ctx, input }) => {
      const member = await membership(ctx, input.organizationId);
      if (member.role === 'owner')
        throw new ORPCError('BAD_REQUEST', {
          message:
            'The owner cannot leave. Transfer ownership or delete the organization.',
        });
      await (await betterAuth()).removeMember({
        body: {
          memberIdOrEmail: member.userId,
          organizationId: input.organizationId,
        },
        headers: ctx.headers,
      });
      return { left: true };
    }),

  remove: protectedProcedure
    .input(z.object({ memberId: z.string().min(1) }))
    .handler(async ({ context: ctx, input }) => {
      const { organizationId } = await activeAdmin(ctx, 'remove members');
      const target = await memberOf(ctx, organizationId, input.memberId);
      if (target.role === 'owner')
        throw new ORPCError('BAD_REQUEST', {
          message: 'The owner cannot be removed.',
        });
      await (await betterAuth()).removeMember({
        body: { memberIdOrEmail: target.userId, organizationId },
        headers: ctx.headers,
      });
      return { removed: true };
    }),

  revokeInvitation: protectedProcedure
    .input(byId)
    .handler(async ({ context: ctx, input }) => {
      const { organizationId } = await activeAdmin(ctx, 'revoke invitations');
      const [found] = await ctx.authDb
        .select({ id: Invitations.id })
        .from(Invitations)
        .where(
          and(
            eq(Invitations.id, input.id),
            eq(Invitations.organizationId, organizationId),
            open(),
          ),
        )
        .limit(1);
      if (!found)
        throw new ORPCError('NOT_FOUND', {
          message: 'This invitation is no longer open.',
        });
      await (await betterAuth()).cancelInvitation({
        body: { invitationId: input.id },
        headers: ctx.headers,
      });
      return { revoked: true };
    }),

  updateRole: protectedProcedure
    .input(
      z.object({
        memberId: z.string().min(1),
        role: z.enum(['admin', 'member', 'owner']),
      }),
    )
    .handler(async ({ context: ctx, input }) => {
      const { member, organizationId } = await activeAdmin(ctx, 'change roles');
      const target = await memberOf(ctx, organizationId, input.memberId);
      if (
        (target.role === 'owner' || input.role === 'owner') &&
        member.role !== 'owner'
      )
        throw new ORPCError('FORBIDDEN', {
          message: 'Only the owner can change who owns the organization.',
        });
      await (await betterAuth()).updateMemberRole({
        body: { memberId: target.id, organizationId, role: input.role },
        headers: ctx.headers,
      });
      return { role: input.role };
    }),
};
