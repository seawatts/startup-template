import { z } from 'zod';

// The input and output of every public operation. Inputs are the exact
// schemas the procedures validate with (packages/api imports them), so the
// contract can't drift from the server. Outputs are what an API key gets
// back: the server's answer, after a trip through JSON (dates as ISO
// strings), with every field the schema doesn't name left out. The app's
// own calls still get the full answer; only the public API is cut to this.

const id = z.string().min(1);
const timestamp = z.iso.datetime({ offset: true });

export const subscriptionStatus = z.enum([
  'active',
  'canceled',
  'incomplete',
  'incomplete_expired',
  'past_due',
  'paused',
  'trialing',
  'unpaid',
]);

// org

export const organization = z.object({
  createdAt: timestamp,
  id,
  logo: z.string().nullable(),
  name: z.string(),
  slug: z.string().nullable(),
  stripeSubscriptionStatus: subscriptionStatus.nullable(),
});

export const orgUpdateNameInput = z.object({
  name: z
    .string()
    .min(3)
    .max(50)
    .regex(
      /^[a-z0-9-]+$/,
      'Name can only contain lowercase letters, numbers, and hyphens',
    ),
});

// user

export const person = z.object({
  createdAt: timestamp,
  email: z.string(),
  id,
  image: z.string().nullable(),
  name: z.string(),
});

// orgMembers

export const member = z.object({
  createdAt: timestamp,
  id,
  role: z.enum(['admin', 'owner', 'member']),
  user: person,
  userId: id,
});

// billing

export const subscriptionStatusOutput = z.object({
  hasAny: z.boolean(),
  isActive: z.boolean(),
  isCanceled: z.boolean(),
  isPaid: z.boolean(),
  isPastDue: z.boolean(),
  isTrialing: z.boolean(),
  status: subscriptionStatus.nullable(),
});

// apiKeyUsage

const usageType = z.enum(['mcp-server']);

export const apiKeyUsageRecentInput = z.object({
  apiKeyId: z.string().optional(),
  limit: z.number().min(1).max(100).default(50),
  type: usageType.optional(),
});

export const apiKeyUsageStatsInput = z.object({
  apiKeyId: z.string().optional(),
  days: z.number().min(1).max(365).default(30),
  type: usageType.optional(),
});

export const usageRecord = z.object({
  apiKeyId: id,
  createdAt: timestamp,
  id,
  type: usageType,
  userId: id,
});

export const usageCount = z.object({ count: z.number(), type: usageType });

// links (the example area)

export const link = z.object({
  code: z.string(),
  createdAt: timestamp,
  id,
  isActive: z.boolean(),
  redirectUrl: z.string(),
});

export const linksListInput = z.object({
  limit: z
    .number()
    .int()
    .min(1)
    .max(100)
    .default(50)
    .describe('How many, newest first (50 unless given, 100 at most).'),
});

export const linkIdInput = z.object({ id });

export const linksCreateInput = z.object({
  code: z
    .string()
    .regex(
      /^[a-z0-9-]{3,64}$/,
      'A code is 3 to 64 lowercase letters, numbers or hyphens.',
    )
    .optional()
    .describe('The part after /s/. Left out, a random one is made.'),
  redirectUrl: z
    .string()
    .url('Enter a full address, starting with https://.')
    .max(2048)
    .describe('Where the link sends people.'),
});

export const linksSetActiveInput = z.object({ active: z.boolean(), id });

export const deleted = z.object({ id });
