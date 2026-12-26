import { afterAll, expect, test } from 'bun:test';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { copy, type NewApp, problems, renamed } from '../new-app';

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

test("a title with a dollar sign's meaning in it is taken as it is", () => {
  expect(
    renamed('x.ts', "'Startup Template'", { ...app, title: 'A & B' }),
  ).toBe("'A & B'");
});
