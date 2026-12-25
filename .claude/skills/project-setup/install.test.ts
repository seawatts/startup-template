// Installs each kind of setup into a throwaway repository: nothing left blank,
// nothing overwritten, and only the parts that setup can use.
import { afterAll, expect, test } from 'bun:test';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { install, PARTS, problems, render, type Setup } from './install';

const setup: Setup = {
  app: 'Acme',
  appleTeam: 'ABCDE12345',
  bundleId: 'com.acme.ios',
  host: 'www.acme.com',
  owner: 'Sam',
  repo: 'acme/acme',
  runner: 'self-hosted',
  timeZone: 'America/New_York',
  visibility: 'private',
};

const roots: string[] = [];
afterAll(() => {
  for (const root of roots) rmSync(root, { force: true, recursive: true });
});

function repository(): string {
  const root = mkdtempSync(join(tmpdir(), 'project-setup-'));
  roots.push(root);
  mkdirSync(join(root, 'scripts'));
  writeFileSync(
    join(root, 'package.json'),
    JSON.stringify({
      name: '@acme/root',
      packageManager: 'bun@1.2.23',
      scripts: { dev: 'x' },
    }),
  );
  writeFileSync(
    join(root, 'scripts/tsconfig.json'),
    JSON.stringify({ include: ['*.ts'] }),
  );
  return root;
}

const kinds: [string, Setup, (typeof PARTS)[number][]][] = [
  ['checks alone', { ...setup, runner: 'github' }, ['checks']],
  [
    'web with schedules',
    { ...setup, runner: 'github' },
    ['release', 'schedules'],
  ],
  ['checks with stress tests', { ...setup, runner: 'github' }, ['stress']],
  ['cleanup alone', { ...setup, runner: 'github' }, ['cleanup']],
  [
    'public with an iPhone app',
    { ...setup, runner: 'github', visibility: 'public' },
    [...PARTS],
  ],
  ['private with its own Mac', setup, [...PARTS]],
];

for (const [name, kind, parts] of kinds)
  test(`${name}: every blank is filled and every local link leads somewhere`, () => {
    const root = repository();
    const { kept, written } = install(root, kind, parts);
    expect(kept).toEqual([]);
    for (const path of written) {
      const text = readFileSync(join(root, path), 'utf8');
      expect([path, text.match(/\{\{[#/^A-Z][A-Z_]*\}\}/)?.[0]]).toEqual([
        path,
        undefined,
      ]);
      if (path.endsWith('.sh'))
        expect(statSync(join(root, path)).mode & 0o111).toBeGreaterThan(0);
      if (!path.endsWith('.md')) continue;
      for (const [, link = ''] of text.matchAll(/\]\(([^)#]+)(?:#[^)]*)?\)/g)) {
        if (/^https?:/.test(link)) continue;
        const target = join(dirname(path), link);
        // A guide the template already has counts.
        const template = join(import.meta.dir, '../../..', target);
        expect([
          path,
          link,
          existsSync(join(root, target)) || existsSync(template),
        ]).toEqual([path, link, true]);
      }
    }
    // Installing again changes nothing.
    expect(install(root, kind, parts).written).toEqual([]);
  });

test("the Mac's runners are only for a private repository", () => {
  expect(problems(setup, PARTS)).toEqual([]);
  expect(problems({ ...setup, visibility: 'public' }, PARTS)).toHaveLength(1);
  const root = repository();
  const { written } = install(
    root,
    { ...setup, runner: 'github', visibility: 'public' },
    [...PARTS],
  );
  expect(written).not.toContain('.github/workflows/ios-ui.yml');
  expect(
    readFileSync(join(root, '.github/workflows/production.yml'), 'utf8'),
  ).not.toContain('self-hosted');
});

test("a file the app changed is kept, unless it's named", () => {
  const root = repository();
  const path = 'docs/agents/issues.md';
  mkdirSync(join(root, 'docs/agents'), { recursive: true });
  writeFileSync(join(root, path), 'ours');
  expect(install(root, setup, ['checks']).kept).toEqual([path]);
  expect(readFileSync(join(root, path), 'utf8')).toBe('ours');
  install(root, setup, ['checks'], { replace: [path] });
  expect(readFileSync(join(root, path), 'utf8')).toContain('Sam');
});

test('a dry run writes nothing', () => {
  const root = repository();
  expect(
    install(root, setup, ['checks'], { dryRun: true }).written.length,
  ).toBeGreaterThan(10);
  expect(existsSync(join(root, 'scripts/pre-merge.ts'))).toBe(false);
});

test('blocks follow the installed parts, and GitHub expressions stay', () => {
  const text =
    'a\n{{#IOS}}\nphone\n{{/IOS}}\nb{{#IOS_RUNNER}}, wakes{{/IOS_RUNNER}}.\n${{ vars.X }}\n';
  expect(render(text, {}, ['ios'])).toBe('a\nphone\nb.\n${{ vars.X }}\n');
  expect(render(text, {}, ['ios-runner'])).toBe(
    'a\nb, wakes.\n${{ vars.X }}\n',
  );
});

test('every scheduled run ends with a summary the owner reads in the project chat', () => {
  const root = repository();
  install(root, { ...setup, runner: 'github' }, ['release', 'schedules']);
  const read = (path: string) => readFileSync(join(root, path), 'utf8');
  const routines = read('docs/agents/routines.md');
  expect(routines).toContain('## How a run ends');
  const skills = [
    ...new Set(
      [...routines.matchAll(/\.claude\/skills\/[\w-]+\/SKILL\.md\)/g)].map(
        (match) => match[0].slice(0, -1),
      ),
    ),
  ];
  expect(skills.length).toBeGreaterThanOrEqual(6);
  for (const skill of skills) {
    expect([skill, read(skill)]).toEqual([
      skill,
      expect.stringContaining('routines.md#how-a-run-ends'),
    ]);
  }
});

test("a private repository's releases move to the Mac only by its variable", () => {
  const root = repository();
  const { written } = install(root, setup, ['release']);
  expect(written).toContain('scripts/release-runner/mac.sh');
  const workflow = readFileSync(
    join(root, '.github/workflows/production.yml'),
    'utf8',
  );
  expect(workflow).toContain(
    "runs-on: ${{ inputs.machine != 'github' && vars.ACME_RUNS_ON || 'ubuntu-latest' }}",
  );
  expect(workflow).toContain('      machine:');
  expect(
    readFileSync(join(root, 'scripts/release-runner/mac.sh'), 'utf8'),
  ).toContain('label=acme-release\n');
  expect(
    readFileSync(join(root, 'scripts/release-runner/mac.sh'), 'utf8'),
  ).toContain('gh variable set ACME_RUNS_ON --repo $repo --body $label');
  expect(
    statSync(join(root, 'scripts/release-runner/mac.sh')).mode & 0o111,
  ).toBeTruthy();
  const github = repository();
  install(github, { ...setup, runner: 'github' }, ['release']);
  expect(existsSync(join(github, 'scripts/release-runner/mac.sh'))).toBe(false);
  expect(
    readFileSync(join(github, '.github/workflows/production.yml'), 'utf8'),
  ).not.toContain('machine:');
});
