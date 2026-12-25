#!/usr/bin/env bun
// Publishes the contract and the SDK to npm when their version isn't there
// yet: what `.github/workflows/sdk-publish.yml` runs on main. Each package
// builds to `dist/`: JavaScript for Node and Bun, declaration files, and a
// package.json whose exports point at them, with workspace versions written
// out. `--dry-run` builds and packs without publishing.
//
// Never publish by hand: `bun sdk:version` then merge is the release.

import { mkdir, rm } from 'node:fs/promises'; // Bun has no directory primitive

const root = `${import.meta.dir}/../..`;
const dryRun = process.argv.includes('--dry-run');
const packages = ['packages/api-contracts', 'packages/sdk'];

type Manifest = {
  name: string;
  version: string;
  description?: string;
  dependencies?: Record<string, string>;
  exports: Record<string, string>;
};

const run = async (cmd: string[], cwd: string) => {
  const child = Bun.spawn(cmd, { cwd, stderr: 'inherit', stdout: 'inherit' });
  if ((await child.exited) !== 0) throw new Error(`${cmd.join(' ')} failed`);
};

async function published(name: string, version: string) {
  const child = Bun.spawn(['npm', 'view', `${name}@${version}`, 'version'], {
    stderr: 'ignore',
    stdout: 'pipe',
  });
  return (await new Response(child.stdout).text()).trim() === version;
}

const versions = new Map<string, string>();
for (const dir of packages) {
  const manifest: Manifest = await Bun.file(
    `${root}/${dir}/package.json`,
  ).json();
  versions.set(manifest.name, manifest.version);
}

for (const dir of packages) {
  const cwd = `${root}/${dir}`;
  const manifest: Manifest = await Bun.file(`${cwd}/package.json`).json();
  if (!dryRun && (await published(manifest.name, manifest.version))) {
    console.log(`${manifest.name}@${manifest.version} is already on npm.`);
    continue;
  }
  const out = `${cwd}/dist`;
  await rm(out, { force: true, recursive: true });
  await mkdir(out, { recursive: true });
  const entries = [...new Bun.Glob('src/*.ts').scanSync({ cwd })].filter(
    (path) => !path.endsWith('.test.ts'),
  );
  await run(
    [
      'bun',
      'build',
      ...entries,
      '--outdir',
      'dist',
      '--target',
      'node',
      '--packages',
      'external',
      '--root',
      'src',
      // Shared modules stay one copy, so `instanceof` and schemas match.
      '--splitting',
    ],
    cwd,
  );
  await run(
    [
      'bunx',
      'tsc',
      '--ignoreConfig',
      '--noEmit',
      'false',
      '--declaration',
      '--emitDeclarationOnly',
      '--outDir',
      'dist',
      '--rootDir',
      'src',
      ...entries,
      '--skipLibCheck',
      '--module',
      'preserve',
      '--moduleResolution',
      'bundler',
      '--target',
      'es2022',
      '--strict',
    ],
    cwd,
  );
  const exports: Record<string, { types: string; default: string }> = {};
  for (const entry of entries) {
    const name = entry.replace(/^src\//, '').replace(/\.ts$/, '');
    exports[`./${name}`] = { default: `./${name}.js`, types: `./${name}.d.ts` };
  }
  const dependencies = Object.fromEntries(
    Object.entries(manifest.dependencies ?? {}).map(([name, range]) => [
      name,
      range.startsWith('workspace:') ? (versions.get(name) ?? range) : range,
    ]),
  );
  // `catalog:` ranges come from the root package.json.
  const { catalog } = await Bun.file(`${root}/package.json`).json();
  for (const [name, range] of Object.entries(dependencies))
    if (range === 'catalog:') dependencies[name] = catalog[name];
  await Bun.write(
    `${out}/package.json`,
    `${JSON.stringify(
      {
        dependencies,
        description: manifest.description,
        exports,
        license: 'MIT',
        name: manifest.name,
        publishConfig: { access: 'public' },
        type: 'module',
        version: manifest.version,
      },
      null,
      2,
    )}\n`,
  );
  for (const file of ['README.md', 'LICENSE'])
    if (await Bun.file(`${cwd}/${file}`).exists())
      await Bun.write(`${out}/${file}`, Bun.file(`${cwd}/${file}`));
  await run(
    dryRun
      ? ['npm', 'pack', '--dry-run']
      : ['npm', 'publish', '--provenance', '--access', 'public'],
    out,
  );
}
