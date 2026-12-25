import {
  index,
  primaryKey,
  text,
  timestamp,
  varchar,
} from 'drizzle-orm/pg-core';

import { schema } from './common';
import { Orgs } from './organizations';

// Work due on a date is a schedule, one per kind and subject (an API key's
// expiry, a trial's end): a chain of workflow runs that sleeps until
// `dueAt`, does the work and asks the subject when it is due next
// (packages/api/src/schedules/run.ts). The token names the live chain: a
// date moved earlier writes a new token and starts a new chain, and a run
// holding an older token stops when it wakes. `startedAt` is the chain's
// last sign of life: empty until its first run was accepted, then stamped
// on every wake, so the reconciliation can tell a lost chain from a
// sleeping one.
export const Schedules = schema.table(
  'schedules',
  {
    createdAt: timestamp('createdAt', { mode: 'date', withTimezone: true })
      .defaultNow()
      .notNull(),
    dueAt: timestamp('dueAt', { mode: 'date', withTimezone: true }).notNull(),
    kind: text('kind').notNull(),
    organizationId: varchar('organizationId', { length: 128 })
      .references(() => Orgs.id, { onDelete: 'cascade' })
      .notNull(),
    startedAt: timestamp('startedAt', { mode: 'date', withTimezone: true }),
    subjectId: text('subjectId').notNull(),
    token: text('token').notNull(),
    updatedAt: timestamp('updatedAt', { mode: 'date', withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.organizationId, table.kind, table.subjectId],
    }),
    index('schedules_dueAt_idx').on(table.dueAt),
  ],
);

export type ScheduleRow = typeof Schedules.$inferSelect;
