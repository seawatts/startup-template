// Which files each premerge check reads, so a check whose files all match a
// commit where it passed is not run again.
//
// A check's key is a hash of every tracked file it reads. `bun premerge`
// writes the keys it proved on this machine, and `bun pr:merge` writes them
// into the squash commit ("Checked: app-tests <key>"), so every clone finds
// them in main's history. The rules are in list.ts, and the full regression
// traces what each check really opens (audit.ts): one that opens a file its
// rule leaves out fails there.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { output, receiptsDirectory } from './core';
import type { Check } from './list';

/** One line per tracked file, `<mode> <type> <hash>\t<path>`, at `commit`. */
const treeOf = (commit: string) =>
  output(['git', 'ls-tree', '-r', '-z', commit]).split('\0').filter(Boolean);

/** The hash of everything `check` reads in `tree` and what runs it. */
export function keyOf(check: Check, tree: string[]): string {
  const hash = createHash('sha256').update(
    `${check.name} ${process.platform} bun ${Bun.version}\n`,
  );
  for (const entry of tree)
    if (check.reads(entry.slice(entry.indexOf('\t') + 1)))
      hash.update(`${entry}\n`);
  return hash.digest('hex').slice(0, 40);
}

/** The keys a commit message carries, as `<check> <key>`. */
export const keysIn = (text: string) =>
  [...text.matchAll(/^Checked: ([a-z-]+ [0-9a-f]{40})\s*$/gm)].map(
    (match) => match[1] ?? '',
  );

const localKey = (proof: string) =>
  join(receiptsDirectory(), 'keys', proof.replace(' ', '-'));

/** Where this commit's checks stand. */
export function readProof(options: { all?: boolean } = {}) {
  const tree = treeOf('HEAD');
  if (tree.length === 0) throw new Error('Could not list the files at HEAD');
  const everything =
    options.all === true || process.env.SEAWATTS_RECHECK === 'enabled';
  const onMain = everything
    ? new Set<string>()
    : new Set(
        keysIn(output(['git', 'log', '-400', '--format=%B', 'origin/main'])),
      );
  const proven = new Set<string>();
  const proofOf = (check: Check) => `${check.name} ${keyOf(check, tree)}`;
  return {
    /** What this run proved or found unchanged, for the merge commit. */
    keys: () => [...proven].sort(),
    /** Notes that `check` ran and passed on these files. */
    passed(check: Check) {
      const proof = proofOf(check);
      proven.add(proof);
      mkdirSync(join(receiptsDirectory(), 'keys'), { recursive: true });
      writeFileSync(localKey(proof), '');
    },
    /** Whether `check` passed before on exactly the files it reads now. */
    unchanged(check: Check): boolean {
      if (everything) return false;
      const proof = proofOf(check);
      if (!onMain.has(proof) && !existsSync(localKey(proof))) return false;
      proven.add(proof);
      return true;
    },
  };
}
