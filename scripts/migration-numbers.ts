import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Two pull requests that each add the next migration are green on their own,
// and whichever merges second breaks main: both claim the same number, and
// drizzle's migrator only runs a journal entry newer than the last one a
// database recorded. This compares a branch's new migrations with the base
// branch as it is now and puts them after every base migration: new numbers
// for the SQL and snapshot files, and journal entries rebuilt from the base
// journal with later times.
//
//   bun migrations:numbers [base]    check against base (default origin/main)
//   bun migrations:renumber [base]   rename this branch's new migrations
//
// `bun premerge` runs the fix after merging the base branch.

const directory = 'packages/db/drizzle';
const root = resolve(import.meta.dir, '..');
const pattern = /^(\d{4})_[a-z0-9_]+\.sql$/;

export type JournalEntry = {
  breakpoints: boolean;
  idx: number;
  tag: string;
  version: string;
  when: number;
};
export type Journal = {
  dialect: string;
  entries: JournalEntry[];
  version: string;
};
export type Rename = { from: string; to: string };

const numberOf = (name: string) => Number(name.slice(0, 4));
const tagOf = (name: string) => name.replace(/\.sql$/, '');

/** The renames that put a branch's added migrations after every base one. */
export function migrationRenames(base: string[], added: string[]): Rename[] {
  const numbers = base.filter((name) => pattern.test(name)).map(numberOf);
  let next = numbers.length ? Math.max(...numbers) + 1 : 0;
  return added
    .filter((name) => pattern.test(name))
    .sort()
    .flatMap((name) => {
      const to = `${String(next++).padStart(4, '0')}${name.slice(4)}`;
      return to === name ? [] : [{ from: name, to }];
    });
}

/**
 * The journal for the base migrations (this branch's version of each entry,
 * or the base's where this branch lacks it, as after a conflicted merge)
 * followed by one entry per added migration, already renamed, each later than
 * every base entry so the migrator runs it.
 */
export function rebuildJournal(
  base: Journal,
  current: Journal,
  added: string[],
): Journal {
  const existing = base.entries.map(
    (entry) => current.entries.find((ours) => ours.tag === entry.tag) ?? entry,
  );
  const last = Math.max(0, ...existing.map((entry) => entry.when));
  const entries = [...existing];
  added
    .filter((name) => pattern.test(name))
    .sort()
    .forEach((name, index) => {
      const suffix = name.slice(4);
      const before = current.entries.find(
        (entry) => `${entry.tag.slice(4)}.sql` === suffix,
      );
      entries.push({
        breakpoints: before?.breakpoints ?? true,
        idx: numberOf(name),
        tag: tagOf(name),
        version: before?.version ?? '7',
        when: Math.max(before?.when ?? 0, last + index + 1),
      });
    });
  return { ...current, entries };
}

function git(args: string[]) {
  const result = Bun.spawnSync(['git', ...args], {
    cwd: root,
    stderr: 'pipe',
    stdout: 'pipe',
  });
  if (result.exitCode !== 0)
    throw new Error(
      `git ${args.join(' ')} failed: ${result.stderr.toString().trim()}`,
    );
  return result.stdout.toString().trim();
}

// Key order differs between drizzle-kit and Biome; compare the content only.
const canonical = (journal: Journal) =>
  JSON.stringify(
    journal.entries.map(({ breakpoints, idx, tag, version, when }) => [
      breakpoints,
      idx,
      tag,
      version,
      when,
    ]),
  );

const lines = (text: string) => text.split('\n').filter(Boolean);

function main() {
  const fix = process.argv[2] === '--fix';
  const base = process.argv[fix ? 3 : 2] ?? 'origin/main';
  const commit = git(['rev-parse', '--verify', `${base}^{commit}`]);
  const since = git(['merge-base', 'HEAD', commit]);
  const onBase = lines(
    git(['ls-tree', '--name-only', `${commit}:${directory}`]),
  );
  const added = lines(
    git([
      'diff',
      '--name-only',
      '--no-renames',
      '--diff-filter=A',
      since,
      'HEAD',
      '--',
      directory,
    ]),
  )
    .map((path) => path.slice(directory.length + 1))
    .filter((name) => pattern.test(name) && !onBase.includes(name));
  const renames = migrationRenames(onBase, added);
  const journalPath = resolve(root, directory, 'meta/_journal.json');
  const baseJournal = JSON.parse(
    git(['show', `${commit}:${directory}/meta/_journal.json`]),
  ) as Journal;
  const current = JSON.parse(readFileSync(journalPath, 'utf8')) as Journal;
  const after = added.map(
    (name) => renames.find((rename) => rename.from === name)?.to ?? name,
  );
  const journal = rebuildJournal(baseJournal, current, after);
  const journalChanged = canonical(journal) !== canonical(current);

  if (!renames.length && !journalChanged) {
    console.info(
      added.length
        ? `New migrations follow ${base}: ${added.sort().join(', ')}`
        : `No new migrations against ${base}.`,
    );
    return;
  }
  if (!fix) {
    console.error(`Migration numbers or journal clash with ${base}. Rename:`);
    for (const { from, to } of renames)
      console.error(`  ${directory}/${from} -> ${to}`);
    if (journalChanged)
      console.error(`  and rebuild ${directory}/meta/_journal.json`);
    console.error(
      'Merge the base branch, then run `bun migrations:renumber` and commit.',
    );
    process.exitCode = 1;
    return;
  }

  // Rename through temporary names so a shift by one cannot overwrite a file
  // that is itself about to move. Each SQL file's snapshot moves with it.
  const path = (name: string) => resolve(root, directory, name);
  const snapshot = (name: string) => `meta/${name.slice(0, 4)}_snapshot.json`;
  const moves = renames.flatMap(({ from, to }) => [
    { from, to },
    ...(existsSync(path(snapshot(from)))
      ? [{ from: snapshot(from), to: snapshot(to) }]
      : []),
  ]);
  for (const { from } of moves) renameSync(path(from), path(`${from}.tmp`));
  for (const { from, to } of moves) {
    renameSync(path(`${from}.tmp`), path(to));
    console.info(`Renamed ${from} -> ${to}`);
  }
  // The first added snapshot follows main's last one, so drizzle-kit diffs
  // the next generated migration against the merged schema.
  const first = after.sort()[0];
  const baseLast = baseJournal.entries.at(-1);
  if (first && baseLast && existsSync(path(snapshot(first)))) {
    const baseSnapshot = JSON.parse(
      git([
        'show',
        `${commit}:${directory}/${snapshot(`${String(baseLast.idx).padStart(4, '0')}_`)}`,
      ]),
    ) as { id: string };
    const ours = JSON.parse(readFileSync(path(snapshot(first)), 'utf8')) as {
      prevId: string;
    };
    ours.prevId = baseSnapshot.id;
    writeFileSync(path(snapshot(first)), `${JSON.stringify(ours, null, 2)}\n`);
  }
  writeFileSync(journalPath, `${JSON.stringify(journal, null, 2)}\n`);
  console.info(`Rebuilt ${directory}/meta/_journal.json`);
}

if (import.meta.main) main();
