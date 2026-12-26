import type { authDb } from '@seawatts/db/auth-client';
import { Orgs } from '@seawatts/db/schema/organizations';
import {
  BILLING_INTERVALS,
  createSubscription,
  getFreePlanPriceId,
  PLAN_TYPES,
  upsertStripeCustomer,
} from '@seawatts/stripe';
import { eq } from 'drizzle-orm';
import { storedSubscriptionStatus } from './subscription-status';

type Transaction = Parameters<Parameters<typeof authDb.transaction>[0]>[0];

type NewOrg = {
  id: string;
  name: string;
  stripeSubscriptionId: string | null;
};

// Gives a new organization its Stripe customer and the free plan. Only for an
// app with payments on (`paymentsOn`); it loads the Stripe SDK, so callers
// import it inside that branch.
export async function startOrgBilling({
  email,
  org,
  tx,
  userId,
}: {
  email: string;
  org: NewOrg;
  tx: Transaction;
  userId: string;
}): Promise<{ stripeCustomerId: string }> {
  const customer = await upsertStripeCustomer({
    additionalMetadata: { orgName: org.name, userId },
    email,
    name: org.name,
    orgId: org.id,
  }).catch((cause) => {
    throw new Error(`No Stripe customer for organization ${org.id}`, { cause });
  });
  if (!customer)
    throw new Error(`No Stripe customer for organization ${org.id}`);

  await tx
    .update(Orgs)
    .set({ stripeCustomerId: customer.id, updatedAt: new Date() })
    .where(eq(Orgs.id, org.id));

  if (!org.stripeSubscriptionId)
    await subscribeToFreePlan({ customerId: customer.id, orgId: org.id, tx });
  return { stripeCustomerId: customer.id };
}

// A failure here is logged and nothing more: the organization is still made.
async function subscribeToFreePlan({
  customerId,
  orgId,
  tx,
}: {
  customerId: string;
  orgId: string;
  tx: Transaction;
}) {
  try {
    const priceId = await getFreePlanPriceId();
    if (!priceId) {
      console.error(`No free plan price for organization ${orgId}`);
      return;
    }
    const subscription = await createSubscription({
      billingInterval: BILLING_INTERVALS.MONTHLY,
      customerId,
      orgId,
      planType: PLAN_TYPES.FREE,
      priceId,
    });
    if (!subscription) {
      console.error(`No free subscription for organization ${orgId}`);
      return;
    }
    await tx
      .update(Orgs)
      .set({
        stripeSubscriptionId: subscription.id,
        stripeSubscriptionStatus: storedSubscriptionStatus(subscription.status),
        updatedAt: new Date(),
      })
      .where(eq(Orgs.id, orgId));
  } catch (error) {
    console.error(
      `Free plan failed for organization ${orgId}:`,
      error instanceof Error ? error.message : error,
    );
  }
}
