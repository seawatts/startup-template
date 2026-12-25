import { describe, expect, test } from 'bun:test';

import {
  type Journal,
  migrationRenames,
  rebuildJournal,
} from './migration-numbers';

const entry = (idx: number, name: string, when: number) => ({
  breakpoints: true,
  idx,
  tag: `${String(idx).padStart(4, '0')}_${name}`,
  version: '7',
  when,
});
const journal = (...entries: ReturnType<typeof entry>[]): Journal => ({
  dialect: 'postgresql',
  entries,
  version: '7',
});

describe('migration numbers', () => {
  test('moves a branch migration after one main added with the same number', () => {
    expect(
      migrationRenames(['0046_a.sql', '0047_main.sql'], ['0047_branch.sql']),
    ).toEqual([{ from: '0047_branch.sql', to: '0048_branch.sql' }]);
  });

  test('leaves migrations that already follow main alone', () => {
    expect(migrationRenames(['0046_a.sql'], ['0047_branch.sql'])).toEqual([]);
  });

  test('rebuilds the journal from main with the branch entries after it', () => {
    const main = journal(entry(46, 'a', 100), entry(47, 'main', 300));
    // After a conflicted merge the branch's journal may lack main's entry.
    const ours = journal(entry(46, 'a', 100), entry(47, 'branch', 200));
    const rebuilt = rebuildJournal(main, ours, ['0048_branch.sql']);
    expect(rebuilt.entries.map((e) => [e.tag, e.when])).toEqual([
      ['0046_a', 100],
      ['0047_main', 300],
      ['0048_branch', 301],
    ]);
  });

  test("keeps this branch's edits to existing entries", () => {
    const main = journal(entry(22, 'x', 5));
    const ours = journal(entry(22, 'x', 7));
    expect(rebuildJournal(main, ours, []).entries[0]?.when).toBe(7);
  });
});
