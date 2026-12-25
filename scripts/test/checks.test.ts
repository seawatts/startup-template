import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// The push and premerge gate: the hook runs the pre-push script, a
// receipt is keyed by tree hash, and SEAWATTS_RECHECK ignores it.
const root = `${import.meta.dir}/../..`;
const receipts = mkdtempSync(join(tmpdir(), 'seawatts-receipts-'));
process.env.SEAWATTS_RECEIPTS_DIR = receipts;
const { hasReceipt, receiptsDirectory, writeReceipt } = await import(
  '../checks/core'
);
const { keyOf, keysIn, readProof } = await import('../checks/inputs');
const { CHECKS } = await import('../checks/list');
const { openedFiles, unlisted } = await import('../checks/audit');
const { squashBody } = await import('../pr-merge');
afterAll(() => rmSync(receipts, { force: true, recursive: true }));

test('lefthook runs the pre-push gate and nothing skips it', async () => {
  const hooks = await Bun.file(`${root}/lefthook.yml`).text();
  expect(hooks).toContain('run: bun scripts/pre-push.ts');
  const manifest = await Bun.file(`${root}/package.json`).text();
  expect(manifest).not.toMatch(/--no-verify|LEFTHOOK=0/);
  expect(manifest).toContain('"premerge": "bun scripts/pre-merge.ts"');
});

test('a receipt covers exactly the tree that passed', async () => {
  const tree = 'a'.repeat(40);
  expect(receiptsDirectory()).toBe(receipts);
  expect(hasReceipt(tree)).toBe(false);
  expect(hasReceipt(undefined)).toBe(false);
  await writeReceipt(tree);
  expect(hasReceipt(tree)).toBe(true);
  expect(hasReceipt('b'.repeat(40))).toBe(false);
  process.env.SEAWATTS_RECHECK = 'enabled';
  expect(hasReceipt(tree)).toBe(false);
  delete process.env.SEAWATTS_RECHECK;
});

const named = (name: string) => {
  const check = CHECKS.find((candidate) => candidate.name === name);
  if (!check) throw new Error(`scripts/checks/list.ts has no ${name}`);
  return check;
};

// Which checks a change to one file runs again.
const rerun = (path: string) =>
  CHECKS.filter((check) => check.reads(path)).map((check) => check.name);

test('a file no rule knows runs every check, and so does a change to the checks', () => {
  for (const path of [
    'bun.lock',
    'new-folder/thing.txt',
    'apps/ios/package.json',
    'scripts/pre-merge.ts',
    'scripts/checks/list.ts',
  ])
    expect(rerun(path)).toEqual(CHECKS.map((check) => check.name));
});

test('each part of the repository runs the checks that read it', () => {
  for (const path of [
    'docs/agents/checks.md',
    'CLAUDE.md',
    '.claude/skills/steward/SKILL.md',
    '.github/workflows/ios-ui.yml',
    'apps/ios/Sources/Home/HomeView.swift',
    'apps/ios/UITests/TourUITests.swift',
  ])
    expect(rerun(path)).toEqual([]);
  for (const path of [
    'packages/db/drizzle/0050_example.sql',
    'apps/web-app/public/icon.png',
    'tooling/typescript/base.json',
  ]) {
    expect(rerun(path)).toContain('typecheck');
    expect(rerun(path)).toContain('app-tests');
    expect(rerun(path)).not.toContain('kit');
  }
  // Scripts are typechecked; their tests run every time (ALWAYS).
  expect(rerun('scripts/mac-cleanup.ts')).toEqual(['typecheck']);
  expect(
    rerun('apps/ios/Packages/SeawattsKit/Sources/SeawattsCore/Store.swift'),
  ).toEqual(['kit']);
});

test("a check's key changes with a file it reads, and only then", () => {
  const entry = (hash: string, path: string) =>
    `100644 blob ${hash.repeat(40)}\t${path}`;
  const code = entry('a', 'packages/api/src/links.ts');
  const guide = entry('b', 'docs/agents/checks.md');
  const key = keyOf(named('app-tests'), [code, guide]);
  expect(key).toMatch(/^[0-9a-f]{40}$/);
  expect(
    keyOf(named('app-tests'), [code, entry('c', 'docs/agents/checks.md')]),
  ).toBe(key);
  expect(
    keyOf(named('app-tests'), [entry('c', 'packages/api/src/links.ts'), guide]),
  ).not.toBe(key);
  expect(keyOf(named('typecheck'), [code, guide])).not.toBe(key);
});

test('the merge commit carries the keys the next premerge reads back', () => {
  const keys = [`app-tests ${'a'.repeat(40)}`, `kit ${'b'.repeat(40)}`];
  const trailers = 'Co-Authored-By: Claude <noreply@anthropic.com>';
  const one = squashBody([{ body: `Why.\n\n${trailers}`, subject: 'x' }], keys);
  expect(one).toBe(
    `Why.\n\n${trailers}\nChecked: ${keys[0]}\nChecked: ${keys[1]}`,
  );
  expect(keysIn(one)).toEqual(keys);
  const two = squashBody(
    [
      { body: '', subject: 'fix(ios): one' },
      { body: '', subject: 'fix(ios): two' },
    ],
    [],
  );
  expect(two).toBe('* fix(ios): one\n\n* fix(ios): two');
  // A mention in a sentence is not proof.
  expect(keysIn(`It said Checked: ${keys[0]}`)).toEqual([]);
});

test('a check is unchanged only after it passed, and --all runs it anyway', () => {
  const first = readProof();
  first.passed(named('typecheck'));
  expect(first.keys()).toHaveLength(1);
  expect(readProof().unchanged(named('typecheck'))).toBe(true);
  expect(readProof({ all: true }).unchanged(named('typecheck'))).toBe(false);
  process.env.SEAWATTS_RECHECK = 'enabled';
  expect(readProof().unchanged(named('typecheck'))).toBe(false);
  delete process.env.SEAWATTS_RECHECK;
});

test('a skipped check says unchanged, never passed', () => {
  const source = readFileSync(join(import.meta.dir, '../pre-merge.ts'), 'utf8');
  expect(source).toContain('`· ${check.label}: unchanged`');
  expect(source).toContain("process.argv.includes('--all')");
});

test('the audit finds a file a check opened that its rule leaves out', () => {
  const trace = [
    '7 openat(AT_FDCWD</r>, ""..., O_RDONLY) = 3</r/docs/agents/checks.md>',
    '7 openat(AT_FDCWD</r>, ""..., O_RDONLY) = 4</r/packages/core/a.ts>',
    '7 openat(AT_FDCWD</r>, ""..., O_RDONLY|O_DIRECTORY) = 5</r/scripts>',
    '7 openat(AT_FDCWD</r>, ""..., O_RDONLY) = -1 ENOENT (No such file)',
    '7 openat(AT_FDCWD</r>, ""..., O_RDONLY) = 6</elsewhere/b.ts>',
  ].join('\n');
  const opened = openedFiles(trace, '/r');
  expect(opened).toEqual(['docs/agents/checks.md', 'packages/core/a.ts']);
  expect(unlisted(named('app-tests'), opened, new Set(opened))).toEqual([
    'docs/agents/checks.md',
  ]);
});

test('premerge stops on a branch with nothing to merge', () => {
  const source = readFileSync(join(import.meta.dir, '../pre-merge.ts'), 'utf8');
  const guard = source.indexOf('if (files.length === 0)');
  expect(guard).toBeGreaterThan(-1);
  expect(guard).toBeLessThan(source.indexOf('of CHECKS'));
  expect(source).toContain('Nothing to merge');
});

test('the full regression runs every check and skips none', () => {
  const source = readFileSync(
    join(import.meta.dir, '../full-regression.ts'),
    'utf8',
  );
  for (const part of ['of ALWAYS', 'CHECKS.filter', 'of present', 'audit.ts'])
    expect(source).toContain(part);
  expect(source).not.toContain('unchanged(');
});

test('check names fit the line a merge commit carries', () => {
  const key = 'a'.repeat(40);
  for (const { name } of CHECKS)
    expect(keysIn(`Checked: ${name} ${key}`)).toEqual([`${name} ${key}`]);
});

test('test files run side by side, each with modules of its own', () => {
  const source = readFileSync(
    join(import.meta.dir, '../checks/core.ts'),
    'utf8',
  );
  expect(source).toContain('`--parallel=${processes}`');
  // A test's mock.module must not reach the next file.
  expect(source).not.toContain('--no-isolate');
});
