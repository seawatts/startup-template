// Run once before merging a pull request: bring the branch up to
// origin/main, put this branch's new migrations after main's, then run the
// checks in scripts/checks/list.ts. A check that already passed on every file
// it reads says "unchanged" and is not run again (scripts/checks/inputs.ts);
// `bun premerge --all` runs them all.
// Migration journal and snapshot conflicts resolve to main's side; the
// renumber step then rebuilds them for this branch. The checks leave a
// receipt for the merged tree, so the push right after runs only the secret
// scan.
//
//   bun premerge && git push
//
// A check with `needsDatabase` starts its own throwaway Postgres (scripts/
// checks/test-postgres.ts); without Postgres installed, name a local one
// in TEST_POSTGRES_ADMIN_URL.
import { cleanTree, step, testDatabases, writeReceipt } from './checks/core';
import { readProof } from './checks/inputs';
import { ALWAYS, CHECKS } from './checks/list';
import { verbose } from './checks/verbose';

const started = Date.now();

const run = (command: string[], options: { allowFail?: boolean } = {}) => {
  const loud = verbose();
  if (loud) console.info(`$ ${command.join(' ')}`);
  const result = Bun.spawnSync(command, {
    stderr: loud ? 'inherit' : 'pipe',
    stdout: loud ? 'inherit' : 'pipe',
  });
  if (result.exitCode !== 0 && !options.allowFail) {
    if (!loud)
      console.error(
        `$ ${command.join(' ')}\n${result.stdout?.toString() ?? ''}${result.stderr?.toString() ?? ''}`,
      );
    console.error(`Failed: ${command.join(' ')}`);
    process.exit(result.exitCode ?? 1);
  }
  return result.exitCode === 0;
};
const output = (command: string[]) =>
  Bun.spawnSync(command, { stderr: 'pipe', stdout: 'pipe' })
    .stdout.toString()
    .trim();

if (output(['git', 'status', '--porcelain'])) {
  console.error('Commit or stash your changes first.');
  process.exit(1);
}

run(['git', 'fetch', 'origin', 'main']);
if (!run(['git', 'merge', '--no-edit', 'origin/main'], { allowFail: true })) {
  const conflicted = output(['git', 'diff', '--name-only', '--diff-filter=U'])
    .split('\n')
    .filter(Boolean);
  const outside = conflicted.filter(
    (path) => !path.startsWith('packages/db/drizzle/meta/'),
  );
  if (outside.length) {
    console.error(
      `Resolve these conflicts, commit, and run bun premerge again:\n  ${outside.join('\n  ')}`,
    );
    process.exit(1);
  }
  run(['git', 'checkout', '--theirs', '--', ...conflicted]);
  run(['git', 'add', '--', ...conflicted]);
  run(['git', 'commit', '--no-edit']);
}

run(['bun', 'scripts/migration-numbers.ts', '--fix', 'origin/main']);
if (output(['git', 'status', '--porcelain', 'packages/db/drizzle'])) {
  run(['bun', 'packages/db/scripts/latest-snapshot.ts']);
  run([
    'bunx',
    '@biomejs/biome',
    'format',
    '--write',
    'packages/db/drizzle/meta',
  ]);
  run(['git', 'add', 'packages/db/drizzle']);
  run(['git', 'commit', '-m', 'chore(db): renumber migrations after main']);
}

run(['bun', 'scripts/migration-numbers.ts', 'origin/main']);

const tree = cleanTree();
const diff = Bun.spawnSync([
  'git',
  'diff',
  '--no-renames',
  '--name-only',
  '-z',
  'origin/main',
  'HEAD',
]);
if (diff.exitCode !== 0)
  throw new Error('Could not compare release changes with main');
const files = diff.stdout.toString().split('\0').filter(Boolean);
// A branch whose work is already on main (a reused branch, or a push of the
// wrong one) would squash into an empty commit: stop before any check runs.
if (files.length === 0) {
  console.error(
    'Nothing to merge: this branch has no changes from origin/main. Check that your commits are on this branch and pushed.',
  );
  process.exit(1);
}
// Main may have brought new dependencies to a cloud session's checkout. It is
// quick when there is nothing to do.
if (process.env.CLAUDE_CODE_REMOTE === 'true') {
  run(['bun', 'install', '--frozen-lockfile']);
}
const proof = readProof({ all: process.argv.includes('--all') });
for (const { command, env, label } of ALWAYS) step(label, command, { env });
for (const check of CHECKS) {
  if (check.present?.() === false) continue;
  if (proof.unchanged(check)) {
    console.info(`· ${check.label}: unchanged`);
    continue;
  }
  const databases = check.needsDatabase ? await testDatabases() : [];
  if (check.needsDatabase && databases.length === 0)
    throw new Error(
      `${check.label} needs Postgres 16 or 17, or TEST_POSTGRES_ADMIN_URL set to a disposable local one.`,
    );
  for (const { command, env, label } of check.steps(databases))
    step(label, command, { env });
  proof.passed(check);
}
if (cleanTree() !== tree) {
  console.error('A check changed tracked files; commit or restore them.');
  process.exit(1);
}
await writeReceipt(tree, proof.keys());
console.info(
  `Premerge passed in ${Math.round((Date.now() - started) / 1000)}s. Push and merge now.`,
);
