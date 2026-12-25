import { stripeSubscriptionStatusEnum } from '@seawatts/db/schema/enums';

export type StoredSubscriptionStatus =
  (typeof stripeSubscriptionStatusEnum.enumValues)[number];

const known = new Set<string>(stripeSubscriptionStatusEnum.enumValues);

// Stripe 22 types a subscription's status as the known values or any other
// string, so a status Stripe adds later can't reach the database enum and
// fail the save. An unknown one is stored as null until the enum names it.
export function storedSubscriptionStatus(
  status: string,
): StoredSubscriptionStatus | null {
  return known.has(status) ? (status as StoredSubscriptionStatus) : null;
}
