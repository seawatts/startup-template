// Makes a new app from this template: a copy with its own name, database
// schema and address, and a first commit still to make. What comes before
// and after is in docs/agents/new-app.md.
//
//   bun new-app tide-table --title 'Tide table' --host tide-table.example.com \
//     --repo you/tide-table --to ../tide-table [--with ai,extension,ios]
import { existsSync } from 'node:fs';
import { chmod, readlink, stat, symlink } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

export type NewApp = {
  /** The web address without https://. */
  host: string;
  /** Seacloud's project name, which the database schema follows. */
  name: string;
  /** owner/name on GitHub. */
  repo: string;
  title: string;
};

type Part = {
  /** Its folders and files. */
  files: string[];
  /** What names it in files that stay, taken out with it. */
  mentions: Record<string, RegExp>;
};

/** What a new app gets only when asked for (`--with`). */
export const parts: Record<string, Part> = {
  ai: {
    files: ['docs/agents/ai.md', 'packages/ai/'],
    mentions: {
      'biome.json': /,\n\s*"!\*\*\/packages\/ai"/,
      'CLAUDE.md': /^- AI: .*\n/m,
      'docs/agents/hosting.md': /^\| `OPENROUTER_API_KEY` .*\n/m,
      'docs/agents/README.md': /^.*\(ai\.md\).*\n/m,
    },
  },
  extension: {
    files: ['apps/chrome-extension/'],
    mentions: {
      'CLAUDE.md': /, `chrome-extension`/,
      'docs/agents/interfaces.md':
        /^### The Chrome extension\n[\s\S]*?\n(?=## )/m,
      'scripts/checks/list.ts': /^ *'\.\/apps\/chrome-extension',\n/m,
    },
  },
  ios: {
    files: ['apps/ios/'],
    // scripts/checks/list.ts keeps its rules: they ask for nothing without it.
    mentions: {
      '.dockerignore': /^apps\/ios\n/m,
      'CLAUDE.md': /, `ios`/,
      'knip.ts': /^ *'apps\/ios',\n/m,
    },
  },
};

/** Why these answers can't be used, or nothing. */
export function problems(app: NewApp): string[] {
  const found: string[] = [];
  // As seacloud has it for a project.
  if (!/^[a-z](?:[a-z0-9]|-(?=[a-z0-9])){1,29}$/.test(app.name))
    found.push('name: 2 to 30 lowercase letters, digits and single hyphens.');
  // It goes into strings in the code, so nothing that could end one.
  if (!/^[\p{L}\p{N}](?:[\p{L}\p{N} .&-]*[\p{L}\p{N}.])?$/u.test(app.title))
    found.push('--title: letters, digits, spaces, dots, & and hyphens.');
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(app.host))
    found.push(
      '--host: the address without https:// (tide-table.example.com).',
    );
  if (!/^[\w-]+\/[\w.-]+$/.test(app.repo)) found.push('--repo: owner/name.');
  return found;
}

/** What only the template needs. */
const templateOnly = [
  'docs/agents/new-app.md',
  'scripts/new-app.ts',
  'scripts/test/new-app.test.ts',
];
/** Lists that name those files, one line each. */
const lists = ['CLAUDE.md', 'docs/agents/README.md', 'package.json'];

const readme = (title: string) => `# ${title}

How to work here: [CLAUDE.md](CLAUDE.md), with the detail in [docs/agents/](docs/agents/README.md).

\`\`\`sh
bun install
bun db:local && . ./.env.database.local
bun dev:next
\`\`\`
`;

/** A file of the template as the new app has it. */
export function renamed(file: string, text: string, app: NewApp): string {
  if (file === 'README.md') return readme(app.title);
  const kept = lists.includes(file)
    ? text
        .split('\n')
        .filter((line) => !line.includes('new-app'))
        .join('\n')
    : text;
  return kept
    .replaceAll('repos/seawatts/startup-template', `repos/${app.repo}`)
    .replaceAll('https://seawatts.sh', `https://${app.host}`)
    .replaceAll('startup_template', app.name.replaceAll('-', '_'))
    .replace(/(?<!seawatts-sh\/)startup-template/g, app.name)
    .replace(/(?:AI-Powered )?Startup [Tt]emplate/g, () => app.title);
}

export async function copy(
  from: string,
  to: string,
  app: NewApp,
  wanted: string[] = [],
) {
  const left = Object.entries(parts)
    .filter(([name]) => !wanted.includes(name))
    .map(([, part]) => part);
  const leftOut = [...templateOnly, ...left.flatMap(({ files }) => files)];
  const listed =
    await Bun.$`git -C ${from} ls-files --cached --others --exclude-standard -z`.text();
  for (const file of listed.split('\0').filter(Boolean)) {
    const source = join(from, file);
    // A file deleted but not committed is still listed.
    if (!existsSync(source)) continue;
    if (
      leftOut.some(
        (one) => file === one || (one.endsWith('/') && file.startsWith(one)),
      )
    )
      continue;
    const target = join(to, file);
    const link = await readlink(source).catch(() => undefined);
    if (link !== undefined) {
      await symlink(link, target);
      continue;
    }
    const bytes = await Bun.file(source).bytes();
    const text = () =>
      left.reduce((text, { mentions }) => {
        const mention = mentions[file];
        return mention ? text.replace(mention, '') : text;
      }, new TextDecoder().decode(bytes));
    const binary = bytes.includes(0);
    await Bun.write(target, binary ? bytes : renamed(file, text(), app));
    await chmod(target, (await stat(source)).mode & 0o777);
  }
}

if (import.meta.main) {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      host: { default: '', type: 'string' },
      repo: { default: '', type: 'string' },
      title: { default: '', type: 'string' },
      to: { default: '', type: 'string' },
      with: { default: '', type: 'string' },
    },
  });
  const app = {
    host: values.host,
    name: positionals[0] ?? '',
    repo: values.repo,
    title: values.title,
  };
  const wanted = values.with.split(',').filter(Boolean);
  const wrong = problems(app);
  const unknown = wanted.filter((name) => !Object.hasOwn(parts, name));
  if (unknown.length > 0)
    wrong.push(`--with: ${unknown} is none of ${Object.keys(parts)}.`);
  if (!values.to) wrong.push('--to: a new folder.');
  else if (existsSync(values.to)) wrong.push(`--to: ${values.to} exists.`);
  if (wrong.length > 0) {
    console.error(wrong.join('\n'));
    process.exit(1);
  }
  const to = resolve(values.to);
  await copy(join(import.meta.dir, '..'), to, app, wanted);
  await Bun.$`git init --quiet --initial-branch main`.cwd(to);
  // The lock file still names the parts left behind; versions stay as locked.
  await Bun.$`bun install`.cwd(to).quiet();
  // A name of another length moves line breaks.
  await Bun.$`bunx biome check --write`.cwd(to).quiet();
  console.log(
    `${to} is ${app.name}. Next: docs/agents/new-app.md in the template.`,
  );
}
