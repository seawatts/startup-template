import { afterAll, expect, test } from 'bun:test';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { copy, type NewApp, parts, problems, renamed } from '../new-app';

const app: NewApp = {
  host: 'tide-table.example.com',
  name: 'tide-table',
  repo: 'sam/tide-table',
  title: 'Tide table',
};
const template = resolve(import.meta.dir, '../..');
const folder = await mkdtemp(join(tmpdir(), 'new-app-'));
afterAll(() => rm(folder, { force: true, recursive: true }));

test('refuses a name, title or address that would break the copy', () => {
  expect(problems(app)).toEqual([]);
  for (const name of ['', 'T', 'Tide', 'tide--table', 'tide-', '1tide', '../x'])
    expect(problems({ ...app, name })).toHaveLength(1);
  for (const title of ['', "Sam's app", 'A\nB', '`x`', '<b>', ' x'])
    expect(problems({ ...app, title })).toHaveLength(1);
  expect(problems({ ...app, host: 'https://x.com' })).toHaveLength(1);
  expect(problems({ ...app, repo: 'tide-table' })).toHaveLength(1);
});

test("the copy has the app's own names, and none of the template's", async () => {
  await copy(template, folder, app);
  const read = (file: string) => Bun.file(join(folder, file)).text();

  expect(await read('packages/db/src/roles.ts')).toContain(
    "schemaName = 'tide_table'",
  );
  expect(await read('packages/db/drizzle/0002_database_roles.sql')).toContain(
    'tide_table_web',
  );
  expect(await read('scripts/github.ts')).toContain('repos/sam/tide-table');
  expect(
    await read('apps/web-app/src/app/(marketing)/_lib/site-url.ts'),
  ).toContain('https://tide-table.example.com');
  expect(await read('apps/web-app/src/app/layout.tsx')).toContain(
    "title: 'Tide table'",
  );
  // Its scripts still run, and the template's own command stayed behind.
  expect(JSON.parse(await read('package.json')).scripts['new-app']).toBe(
    undefined,
  );
  expect(await Bun.file(join(folder, 'scripts/new-app.ts')).exists()).toBe(
    false,
  );
  for (const file of ['CLAUDE.md', 'README.md', 'docs/agents/README.md'])
    expect(await read(file)).not.toContain('new-app');
  expect(await read('README.md')).toStartWith('# Tide table\n');
  expect(
    (await stat(join(folder, '.claude/hooks/session-start.sh'))).mode & 0o100,
  ).toBe(0o100);

  // -I skips pictures; the last pattern is the link to the public template.
  const left =
    await Bun.$`grep -rnIE "startup_template|startup-template" ${folder}`
      .nothrow()
      .text();
  expect(
    left.split('\n').filter((line) => line && !line.includes('seawatts-sh/')),
  ).toEqual([]);
});

test('a part comes only when asked for, and nothing names one that did not', async () => {
  const has = async (root: string, part: string) =>
    (
      await Bun.$`ls -d ${parts[part]?.files.map((file) => join(root, file))}`
        .nothrow()
        .quiet()
    ).exitCode === 0;
  for (const part of Object.keys(parts))
    expect(await has(folder, part)).toBe(false);
  // Those that may stay: rules for a folder that can come later.
  const names =
    await Bun.$`grep -rnIE "packages/ai|@seawatts/ai\\b|agents/ai\\.md|\\(ai\\.md|chrome-extension|apps/ios" ${folder} --exclude=bun.lock --exclude-dir=.claude --exclude-dir=.cursor --exclude=list.ts --exclude=checks.test.ts`
      .nothrow()
      .text();
  expect(names).toBe('');
  const checks = await Bun.file(join(folder, 'scripts/checks/list.ts')).text();
  expect(checks).not.toContain('chrome-extension');

  const full = await mkdtemp(join(tmpdir(), 'new-app-full-'));
  try {
    await copy(template, full, app, Object.keys(parts));
    for (const [name, { mentions }] of Object.entries(parts)) {
      expect(await has(full, name)).toBe(true);
      // Every mention is really there to take out.
      for (const [file, mention] of Object.entries(mentions))
        expect(await Bun.file(join(full, file)).text()).toMatch(mention);
    }
  } finally {
    await rm(full, { force: true, recursive: true });
  }
});

test("a title with a dollar sign's meaning in it is taken as it is", () => {
  expect(
    renamed('x.ts', "'Startup Template'", { ...app, title: 'A & B' }),
  ).toBe("'A & B'");
});
