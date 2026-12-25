import { boolean, index, text, timestamp, varchar } from 'drizzle-orm/pg-core';

import { ApiKeys } from './api-keys';
import { schema } from './common';
import { Orgs } from './organizations';
import { Users } from './users';

// AI apps that people connect over OAuth, such as Claude or ChatGPT
// (packages/api/src/services/connected-apps.ts). A connection is an API key
// of the person who allowed it; these rows are how the app gets and renews
// short-lived tokens for that key. Only hashes of codes and tokens are kept.

/** A person's yes, waiting for the app to swap it for tokens: minutes. */
export const OAuthCodes = schema.table('oauthCodes', {
  challenge: text('challenge').notNull(),
  clientHash: text('clientHash').notNull(),
  clientName: text('clientName').notNull(),
  codeHash: text('codeHash').primaryKey(),
  createdAt: timestamp('createdAt', { mode: 'date', withTimezone: true })
    .defaultNow()
    .notNull(),
  expiresAt: timestamp('expiresAt', {
    mode: 'date',
    withTimezone: true,
  }).notNull(),
  organizationId: varchar('organizationId', { length: 128 })
    .references(() => Orgs.id, { onDelete: 'cascade' })
    .notNull(),
  redirectUri: text('redirectUri').notNull(),
  userId: varchar('userId', { length: 128 })
    .references(() => Users.id, { onDelete: 'cascade' })
    .notNull(),
});

/**
 * An access token (an hour) or a refresh token (thirty days) for one
 * connection. A refresh token is spent by its first use; one that comes
 * back later was copied, and the whole connection ends.
 */
export const OAuthTokens = schema.table(
  'oauthTokens',
  {
    apiKeyId: varchar('apiKeyId', { length: 128 })
      .references(() => ApiKeys.id, { onDelete: 'cascade' })
      .notNull(),
    clientHash: text('clientHash').notNull(),
    createdAt: timestamp('createdAt', { mode: 'date', withTimezone: true })
      .defaultNow()
      .notNull(),
    expiresAt: timestamp('expiresAt', {
      mode: 'date',
      withTimezone: true,
    }).notNull(),
    organizationId: varchar('organizationId', { length: 128 })
      .references(() => Orgs.id, { onDelete: 'cascade' })
      .notNull(),
    refresh: boolean('refresh').notNull(),
    spentAt: timestamp('spentAt', { mode: 'date', withTimezone: true }),
    tokenHash: text('tokenHash').primaryKey(),
  },
  (table) => [index('oauthTokens_apiKeyId_idx').on(table.apiKeyId)],
);
