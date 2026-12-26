import { authDb } from '@seawatts/db/auth-client';
import { ApiKeys } from '@seawatts/db/schema/api-keys';
import { OrgMembers, Orgs } from '@seawatts/db/schema/organizations';
import { Users } from '@seawatts/db/schema/users';
import { inTenant } from '@seawatts/db/transaction';
import { generateRandomName, generateUniqueOrgName } from '@seawatts/id';
import { paymentsOn } from '@seawatts/stripe/payments';
import { eq } from 'drizzle-orm';

type Transaction = Parameters<Parameters<typeof authDb.transaction>[0]>[0];

type UpsertOrgParams = {
  orgId?: string;
  name: string;
  userId: string;
};

type UpsertOrgResult = {
  org: {
    id: string;
    name: string;
    stripeCustomerId: string;
  };
  apiKey: {
    id: string;
    key: string;
    name: string;
  };
};

// Helper function to create or update org membership
async function ensureOrgMembership({
  organizationId,
  userId,
  tx,
}: {
  organizationId: string;
  userId: string;
  tx: Transaction;
}) {
  await tx
    .insert(OrgMembers)
    .values({
      organizationId,
      role: 'admin',
      userId,
    })
    .onConflictDoUpdate({
      set: {
        role: 'admin',
      },
      target: [OrgMembers.organizationId, OrgMembers.userId],
    });
}

// The default API key is a tenant row: it is written in the organization's
// own transaction, as the web role, after the organization itself has been
// committed by the auth role. Safe to run again: an organization that has a
// key keeps it.
async function ensureDefaultApiKey({
  organizationId,
  userId,
}: {
  organizationId: string;
  userId: string;
}) {
  return inTenant(organizationId, async (tx) => {
    const existingApiKey = await tx
      .select()
      .from(ApiKeys)
      .where(eq(ApiKeys.organizationId, organizationId))
      .limit(1)
      .then((rows) => rows[0]);

    if (existingApiKey) {
      return existingApiKey;
    }

    const [apiKey] = await tx
      .insert(ApiKeys)
      .values({
        name: 'Default',
        organizationId,
        userId,
      })
      .onConflictDoUpdate({
        set: {
          updatedAt: new Date(),
        },
        target: ApiKeys.key,
      })
      .returning();

    if (!apiKey) {
      throw new Error(
        `Failed to create API key for organizationId: ${organizationId}, userId: ${userId}`,
      );
    }

    return apiKey;
  });
}

async function upsertOrgInDatabase({
  orgId,
  name,
  stripeCustomerId,
  tx,
}: {
  orgId: string;
  name: string;
  stripeCustomerId?: string;
  tx: Transaction;
}) {
  const [org] = await tx
    .insert(Orgs)
    .values({
      id: orgId,
      name,
      slug: generateRandomName(),
      stripeCustomerId,
    })
    .onConflictDoUpdate({
      set: {
        name,
        stripeCustomerId,
        updatedAt: new Date(),
      },
      target: [Orgs.id],
    })
    .returning();

  if (!org) {
    throw new Error(
      `Failed to create or update organization for orgId: ${orgId}, name: ${name}`,
    );
  }

  return org;
}

type OrgSummary = UpsertOrgResult['org'];

// An existing organization: make sure the person is a member of it.
async function joinOrg({
  org,
  tx,
  userId,
}: {
  org: {
    id: string;
    name: string;
    stripeCustomerId: string | null;
  };
  tx: Transaction;
  userId: string;
}): Promise<OrgSummary> {
  await ensureOrgMembership({ organizationId: org.id, tx, userId });
  return {
    id: org.id,
    name: org.name,
    stripeCustomerId: org.stripeCustomerId || '',
  };
}

// Helper function to check if we should use an existing organization
async function findExistingOrg({
  orgId,
  userId,
  tx,
}: {
  orgId?: string;
  userId: string;
  tx: Transaction;
}): Promise<{
  org: {
    id: string;
    name: string;
    stripeCustomerId: string | null;
  };
  reason: string;
} | null> {
  // Run all possible org existence checks in parallel
  const [existingMembership, existingOrgByOrgId] = await Promise.all([
    // Check 1: User already has an org membership
    tx
      .select()
      .from(OrgMembers)
      .where(eq(OrgMembers.userId, userId))
      .limit(1)
      .then((rows) => rows[0]),
    // Check 2: If orgId is provided, check if organization already exists
    orgId
      ? tx
          .select()
          .from(Orgs)
          .where(eq(Orgs.id, orgId))
          .limit(1)
          .then((rows) => rows[0])
      : null,
  ]);

  // Check 1: User already has an org membership
  if (existingMembership && !orgId) {
    const existingOrg = await tx
      .select()
      .from(Orgs)
      .where(eq(Orgs.id, existingMembership.organizationId))
      .limit(1)
      .then((rows) => rows[0]);

    // A missing default API key is made after this transaction.
    if (existingOrg) return { org: existingOrg, reason: 'existing_membership' };
  }

  // Check 2: If orgId is provided, check if organization already exists
  if (existingOrgByOrgId) {
    console.log(
      'Organization already exists for orgId:',
      orgId,
      'using existing org:',
      existingOrgByOrgId.id,
    );
    return { org: existingOrgByOrgId, reason: 'existing_org_id' };
  }

  return null;
}

export async function upsertOrg({
  orgId,
  name,
  userId,
}: UpsertOrgParams): Promise<UpsertOrgResult> {
  // People and organizations belong to the auth role; the API key belongs to
  // the organization's tenant rows. Two roles, so two transactions: the
  // organization commits first, then its key is made.
  const org = await authDb.transaction(async (tx) => {
    // Check for existing organizations first
    const existingOrgResult = await findExistingOrg({ orgId, tx, userId });
    if (existingOrgResult) {
      return joinOrg({
        org: existingOrgResult.org,
        tx,
        userId,
      });
    }

    // Get user from database
    const existingUser = await tx
      .select()
      .from(Users)
      .where(eq(Users.id, userId))
      .limit(1)
      .then((rows) => rows[0]);

    if (!existingUser) {
      throw new Error(`User not found for userId: ${userId}`);
    }

    // Generate unique org ID if not provided
    const finalOrgId = orgId || generateRandomName();
    let finalOrgName = name;

    // Check if organization name already exists in database
    const existingOrgByName = await tx
      .select()
      .from(Orgs)
      .where(eq(Orgs.name, name))
      .limit(1)
      .then((rows) => rows[0]);

    if (existingOrgByName) {
      // Generate a new unique name
      finalOrgName = generateUniqueOrgName();
    }

    // Final check: Double-check that the organization wasn't created by another process
    const finalCheckOrg = await tx
      .select()
      .from(Orgs)
      .where(eq(Orgs.id, finalOrgId))
      .limit(1)
      .then((rows) => rows[0]);

    if (finalCheckOrg) {
      console.log(
        'Organization was created by another process, using existing org:',
        finalCheckOrg.id,
      );
      return joinOrg({
        org: finalCheckOrg,
        tx,
        userId,
      });
    }

    // Upsert org in database (no Stripe customer ID initially)
    const org = await upsertOrgInDatabase({
      name: finalOrgName,
      orgId: finalOrgId,
      tx,
    });

    // The Stripe SDK loads only in an app with payments on.
    const billing = paymentsOn()
      ? await (await import('./org-billing')).startOrgBilling({
          email: existingUser.email,
          org,
          tx,
          userId,
        })
      : {};

    return joinOrg({
      org: { ...org, ...billing },
      tx,
      userId,
    });
  });

  const apiKey = await ensureDefaultApiKey({
    organizationId: org.id,
    userId,
  });
  return {
    apiKey: { id: apiKey.id, key: apiKey.key, name: apiKey.name },
    org,
  };
}
