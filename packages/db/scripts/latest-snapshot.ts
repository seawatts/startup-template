import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { generateDrizzleJson } from 'drizzle-kit/api';
import config from '../drizzle.config';

// Every table and enum in one object. App code imports each table from its
// own file in `schema/`; only this script needs them all.
const schemaFolder = resolve(import.meta.dir, '../src/schema');
const schema: Record<string, unknown> = Object.assign(
  {},
  ...(await Promise.all(
    readdirSync(schemaFolder)
      .filter((file) => file.endsWith('.ts'))
      .sort()
      .map((file) => import(resolve(schemaFolder, file))),
  )),
);

// After `bun migrations:renumber` moves a branch's migration behind main's,
// a conflicted merge may have left that migration without its snapshot, or
// with one that does not know main's changes. drizzle-kit diffs the next
// migration against the newest snapshot, so this rewrites the newest one from
// the schema files, chained to the snapshot before it.

const folder = resolve(import.meta.dir, '../drizzle');
const journal = JSON.parse(
  readFileSync(resolve(folder, 'meta/_journal.json'), 'utf8'),
) as {
  entries: { idx: number }[];
};
const path = (idx: number) =>
  resolve(folder, `meta/${String(idx).padStart(4, '0')}_snapshot.json`);
const [previous, last] = journal.entries.slice(-2).map((entry) => entry.idx);
if (previous === undefined || last === undefined)
  throw new Error('The journal has under two entries.');
if (!existsSync(path(previous))) throw new Error(`Missing ${path(previous)}`);

const prevId = (
  JSON.parse(readFileSync(path(previous), 'utf8')) as { id: string }
).id;
const current = existsSync(path(last))
  ? (JSON.parse(readFileSync(path(last), 'utf8')) as { id: string })
  : undefined;
const next = generateDrizzleJson(schema, prevId, config.schemaFilter);
const written = { ...next, id: current?.id ?? next.id, prevId };
writeFileSync(path(last), `${JSON.stringify(written, null, 2)}\n`);
console.info(`Wrote ${path(last)} from the schema files`);
