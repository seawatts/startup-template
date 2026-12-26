import { Orgs } from '@seawatts/db/schema/organizations';
import { emailOn } from '@seawatts/email/email-on';
import { publicOrigins } from '@seawatts/utils/hosting';
import { eq } from 'drizzle-orm';
import type { Context } from '../context';

/**
 * Emails an invitation's link and says whether it went out. The invitation
 * stands either way: the inviter can copy its link.
 */
export async function emailInvitation(
  ctx: Context,
  { id, to }: { id: string; to: string },
): Promise<boolean> {
  const [origin] = publicOrigins();
  if (!emailOn() || !origin || !ctx.auth.orgId) return false;

  // Loaded here and not with the area (docs/agents/speed.md).
  const [{ sendEmail }, { InvitationEmail }, { captureProductEvent }] =
    await Promise.all([
      import('@seawatts/email/send'),
      import('@seawatts/email/invitation-email'),
      import('@seawatts/analytics/capture'),
    ]);
  let ok = false;
  try {
    const [org] = await ctx.authDb
      .select({ name: Orgs.name })
      .from(Orgs)
      .where(eq(Orgs.id, ctx.auth.orgId))
      .limit(1);
    const organization = org?.name ?? 'an organization';
    const inviter = ctx.user?.name || 'A teammate';
    await sendEmail({
      subject: `${inviter} invited you to ${organization}`,
      template: InvitationEmail({
        inviter,
        organization,
        url: `${origin}/app/invitation/${id}`,
      }),
      to,
    });
    ok = true;
  } catch (error) {
    const { reportServerError } = await import('@seawatts/analytics/errors');
    void reportServerError(error, {
      area: 'email.invitation',
      code: 'email_failed',
      organizationId: ctx.auth.orgId,
    });
  }
  void captureProductEvent({
    event: 'email_sent',
    organizationId: ctx.auth.orgId,
    properties: { kind: 'invitation', ok },
    surface: 'web',
    userId: ctx.auth.userId,
  });
  return ok;
}
