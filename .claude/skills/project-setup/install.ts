// Copies this skill's reusable parts into the repository it runs in, with the
// project's own names filled in. Read SKILL.md first: it says what each part
// needs before and after.
//
//   bun .claude/skills/project-setup/install.ts --config setup.json --parts checks,release --dry-run
//   bun .claude/skills/project-setup/install.ts --config setup.json --parts checks,release
//
// A file that already exists with other content is left alone and named, so
// nothing is overwritten unasked; `--replace <path>` takes the skill's version
// of that one file.
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';

const ASSETS = join(import.meta.dir, 'assets');

export const PARTS = [
  'checks',
  'release',
  'ios',
  'cleanup',
  'schedules',
  'stress',
] as const;
type Part = (typeof PARTS)[number];
/** What a part's files import or call from another part. */
const NEEDS: Record<Part, Part[]> = {
  checks: [],
  cleanup: [],
  // Builds and simulators pile up fastest, so iPhone work brings the cleanup.
  ios: ['checks', 'release', 'cleanup'],
  release: ['checks'],
  schedules: ['checks'],
  // It borrows the checks' throwaway databases.
  stress: ['checks'],
};

export type Setup = {
  /** The product's name in letters and digits, also the Xcode scheme: Acme. */
  app: string;
  /** Apple Developer team id. Only with the ios part. */
  appleTeam?: string;
  /** The iPhone app's bundle id. Only with the ios part. */
  bundleId?: string;
  /** The production web address without https://: www.acme.com. */
  host: string;
  /** The checkout on the Mac, from the home folder. */
  macCheckout?: string;
  /** Who gives the go on production, as the guides should name them. */
  owner: string;
  /** owner/name on GitHub. */
  repo: string;
  /** Where the release and the iPhone jobs run. */
  runner: 'github' | 'self-hosted';
  /** IANA time zone the schedules and build notes use. */
  timeZone: string;
  visibility: 'private' | 'public';
};

/** Why a setup can't be used, or nothing. */
export function problems(setup: Setup, parts: readonly string[]): string[] {
  const found: string[] = [];
  const need = (ok: unknown, message: string) => {
    if (!ok) found.push(message);
  };
  need(
    /^[A-Z][A-Za-z0-9]*$/.test(setup.app ?? ''),
    'app: letters and digits, starting with a capital (Acme).',
  );
  need(/^[\w.-]+\/[\w.-]+$/.test(setup.repo ?? ''), 'repo: owner/name.');
  need(
    /^[a-z0-9.-]+\.[a-z]+$/.test(setup.host ?? ''),
    'host: the production address without https://.',
  );
  need(setup.owner?.trim(), 'owner: who gives the go on production.');
  need(
    ['private', 'public'].includes(setup.visibility),
    'visibility: private or public.',
  );
  need(
    ['github', 'self-hosted'].includes(setup.runner),
    'runner: github or self-hosted.',
  );
  need(
    !(setup.visibility === 'public' && setup.runner === 'self-hosted'),
    "runner: a public repository can't use the Mac's runners, since a pull request from a stranger could run code on it. Use github.",
  );
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: setup.timeZone });
    need(setup.timeZone, 'timeZone: an IANA name (America/New_York).');
  } catch {
    found.push('timeZone: an IANA name (America/New_York).');
  }
  need(
    !setup.macCheckout || !/^[~/]/.test(setup.macCheckout),
    'macCheckout: a path from the home folder, with no leading ~ or /.',
  );
  if (parts.includes('ios')) {
    need(
      /^[A-Za-z][\w-]*(\.[\w-]+)+$/.test(setup.bundleId ?? ''),
      'bundleId: com.acme.ios.',
    );
    need(
      /^[A-Z0-9]{10}$/.test(setup.appleTeam ?? ''),
      'appleTeam: the ten-character team id.',
    );
  }
  for (const part of parts)
    need(
      (PARTS as readonly string[]).includes(part),
      `parts: there is no ${part} (${PARTS.join(', ')}).`,
    );
  return found;
}

/** The asset folders to copy: the parts, what they need, and the runner's. */
export function folders(parts: readonly Part[], setup: Setup): string[] {
  const wanted = new Set<Part>();
  const add = (part: Part) => {
    for (const needed of NEEDS[part]) add(needed);
    wanted.add(part);
  };
  for (const part of parts) add(part);
  const list: string[] = PARTS.filter((part) => wanted.has(part));
  if (wanted.has('ios') && setup.runner === 'self-hosted')
    list.push('ios-runner');
  // The release jobs move to Linux runners in a VM on the Mac only while a
  // repository variable says so (docs/agents/production.md).
  if (wanted.has('release') && setup.runner === 'self-hosted')
    list.push('release-runner');
  return list;
}

type Manifest = { name: string; packageManager?: string };

/** The word each placeholder stands for. */
export function values(setup: Setup, manifest: Manifest) {
  const slug = setup.app.toLowerCase();
  const bun = manifest.packageManager?.match(/^bun@(\d+\.\d+\.\d+)/)?.[1];
  if (!bun) throw new Error('package.json names no bun@x.y.z packageManager.');
  const scope = manifest.name.match(/^(@[^/]+)\//)?.[1];
  if (!scope) throw new Error('package.json has no @scope/ in its name.');
  return {
    APP: setup.app,
    APPLE_TEAM: setup.appleTeam ?? '',
    BUN: bun,
    BUNDLE_ID: setup.bundleId ?? '',
    ENV: slug.toUpperCase(),
    HOST: setup.host,
    MAC_CHECKOUT: setup.macCheckout ?? `src/github.com/${setup.repo}`,
    OWNER: setup.owner,
    // GitHub's runners unless the repository variable names the Mac's.
    RELEASE_RUNNER:
      setup.runner === 'self-hosted'
        ? `\${{ inputs.machine != 'github' && vars.${slug.toUpperCase()}_RUNS_ON || 'ubuntu-latest' }}`
        : 'ubuntu-latest',
    REPO: setup.repo,
    SCOPE: scope,
    SLUG: slug,
    TIME_ZONE: setup.timeZone,
  };
}

/**
 * Fills `{{NAME}}` and keeps or drops `{{#PART}}…{{/PART}}` blocks. GitHub's
 * own `${{ … }}` has spaces inside the braces, so it is never touched.
 */
export function render(
  text: string,
  words: Record<string, string>,
  installed: readonly string[],
): string {
  const has = (key: string) =>
    installed.includes(key.toLowerCase().replaceAll('_', '-'));
  return text
    .replace(
      /(\n?)\{\{([#^])([A-Z_]+)\}\}\n?([\s\S]*?)\{\{\/\3\}\}(\n?)/g,
      (_, before, kind, key, body, after) =>
        has(key) === (kind === '#')
          ? `${before}${body}${body.endsWith('\n') ? '' : after}`
          : before,
    )
    .replace(/\{\{([A-Z_]+)\}\}/g, (_, key) => {
      const word = words[key];
      if (!word) throw new Error(`Nothing to put in for {{${key}}}.`);
      return word;
    });
}

const SCRIPTS: Record<string, Record<string, string>> = {
  checks: {
    'issues:check': 'bun scripts/issues.ts check',
    'issues:new': 'bun scripts/issues.ts new',
    'migrations:numbers': 'bun scripts/migration-numbers.ts',
    'migrations:renumber': 'bun scripts/migration-numbers.ts --fix',
    'pr:merge': 'bun scripts/pr-merge.ts',
    premerge: 'bun scripts/pre-merge.ts',
    regression: 'bun scripts/full-regression.ts',
  },
  cleanup: { 'mac:cleanup': 'bun scripts/mac-cleanup.ts' },
  ios: {
    'ios:archive': 'bun scripts/ios-release.ts',
    ...Object.fromEntries(
      [
        'build',
        'cleanup',
        'compile',
        'figures',
        'generate',
        'kit',
        'locked',
        'open',
        'record',
        'run',
        'shots',
        'status',
        'store-shots',
        'test',
        'watch',
        'watch-figures',
        'watch-test',
      ].map((name) => [`ios:${name}`, `bun apps/ios/scripts/ios.ts ${name}`]),
    ),
    'ios:testflight': 'bun scripts/ios-testflight-mac.ts',
  },
  'ios-runner': { 'ios:runner': 'bun scripts/ios-runner-mac.ts' },
  stress: { stress: 'bun scripts/stress.ts' },
};

const NEXT: Record<string, string[]> = {
  checks: [
    'lefthook.yml: make `bun scripts/pre-push.ts` the one pre-push command. It scans for secrets and typechecks.',
    'scripts/checks/list.ts: name the test folders that pass from a clean checkout, and turn on the web build once it passes with placeholder values.',
    'Run `bun regression`, then `bun premerge` on a branch.',
  ],
  cleanup: [
    'On the Mac run `bun mac:cleanup --dry-run`, show the owner the list, then `bun mac:cleanup install` for every three days.',
  ],
  ios: [
    'Add the `sharp` package to the root devDependencies (contact sheets).',
    'apps/ios/project.yml: name the app and its scheme like `app` in the setup file, put Config/Base.xcconfig under configFiles, and add unit and UI test targets (references/iphone.md).',
    'scripts/ios-release.ts: list every registered bundle id.',
    'Does another project build on the same Mac? It has to join the shared line too (references/iphone.md).',
    'Take any .xcodeproj out of git: XcodeGen makes it. On the Mac run `bun ios:compile`, then `bun ios:testflight install`.',
  ],
  'ios-runner': [
    'On the Mac run `bun ios:runner install`, then start ios-ui.yml once by hand.',
  ],
  release: [
    'Delete .github/workflows/database-migration.yml: production.yml migrates now, and two migrations must never run at once.',
    'GitHub: the VERCEL_TOKEN secret and the VERCEL_ORG_ID and VERCEL_PROJECT_ID variables.',
    'apps/web-app/vercel.json: set git.deploymentEnabled to {"**": false, "main": true} now (no previews), and `main` to false last, once the first run has migrated. That is the switch that hands deploys to the workflow.',
  ],
  'release-runner': [
    "On the Mac run `bash scripts/release-runner/mac.sh install`, then, with the owner's go, the `gh variable set` line it prints (docs/agents/production.md).",
  ],
  schedules: [
    'Create the scheduled tasks from references/schedules.md, once the owner says yes. Run each one by hand first.',
  ],
  stress: [
    'Write the first stress test for the code where order matters most, and see it catch a bug put there on purpose (docs/agents/stress-tests.md).',
  ],
};

function assetFiles(folder: string): string[] {
  return readdirSync(join(ASSETS, folder), {
    recursive: true,
    withFileTypes: true,
  })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.tmpl'))
    .map((entry) =>
      join(entry.parentPath, entry.name).slice(join(ASSETS, folder).length + 1),
    )
    .sort();
}

/** The formatter moves lines, commas and brackets; that isn't a change. */
const sameCode = (a: string, b: string) => {
  const bare = (text: string) => text.replace(/[\s,()]/g, '');
  return bare(a) === bare(b);
};

export type Outcome = { kept: string[]; same: string[]; written: string[] };

export function install(
  root: string,
  setup: Setup,
  parts: readonly Part[],
  options: { dryRun?: boolean; replace?: readonly string[] } = {},
): Outcome {
  const manifestPath = join(root, 'package.json');
  const manifest = JSON.parse(
    readFileSync(manifestPath, 'utf8'),
  ) as Manifest & {
    scripts?: Record<string, string>;
  };
  const words = values(setup, manifest);
  const wanted = folders(parts, setup);
  const outcome: Outcome = { kept: [], same: [], written: [] };
  // Render everything before writing anything: a gap stops with no half-copy.
  const files = wanted.flatMap((folder) =>
    assetFiles(folder).map((asset) => ({
      path: asset.replace(/\.tmpl$/, ''),
      text: render(
        readFileSync(join(ASSETS, folder, asset), 'utf8'),
        words,
        wanted,
      ),
    })),
  );
  const write = (path: string, text: string) => {
    outcome.written.push(path);
    if (options.dryRun) return;
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
    if (path.endsWith('.sh')) chmodSync(join(root, path), 0o755);
  };
  for (const { path, text } of files) {
    const target = join(root, path);
    if (!existsSync(target)) write(path, text);
    else if (sameCode(readFileSync(target, 'utf8'), text))
      outcome.same.push(path);
    else if (options.replace?.includes(path)) write(path, text);
    else outcome.kept.push(path);
  }

  const scripts = { ...manifest.scripts };
  for (const folder of wanted)
    for (const [name, command] of Object.entries(SCRIPTS[folder] ?? {})) {
      if (scripts[name] && scripts[name] !== command)
        outcome.kept.push(`package.json script ${name}`);
      else scripts[name] = command;
    }
  if (JSON.stringify(scripts) !== JSON.stringify(manifest.scripts))
    write(
      'package.json',
      `${JSON.stringify({ ...manifest, scripts: Object.fromEntries(Object.entries(scripts).sort(([a], [b]) => (a < b ? -1 : 1))) }, null, 2)}\n`,
    );
  if (wanted.includes('ios')) {
    const ignore = existsSync(join(root, '.gitignore'))
      ? readFileSync(join(root, '.gitignore'), 'utf8')
      : '';
    const lines = ['.review-shots/', 'apps/ios/*.xcodeproj/'].filter(
      (line) => !ignore.split('\n').includes(line),
    );
    if (lines.length > 0)
      write(
        '.gitignore',
        `${ignore.trimEnd()}\n\n# iPhone captures and the generated Xcode project\n${lines.join('\n')}\n`,
      );
  }
  const tsconfig = join(root, 'scripts/tsconfig.json');
  if (existsSync(tsconfig)) {
    const config = JSON.parse(readFileSync(tsconfig, 'utf8')) as {
      compilerOptions?: { lib?: string[] };
      include?: string[];
    };
    const before = JSON.stringify(config);
    if (config.include && !config.include.includes('checks'))
      config.include.push('checks');
    // findLast and toSorted.
    config.compilerOptions = { lib: ['ES2023'], ...config.compilerOptions };
    if (JSON.stringify(config) !== before)
      write('scripts/tsconfig.json', `${JSON.stringify(config, null, 2)}\n`);
  }
  return outcome;
}

function option(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index === -1 ? undefined : process.argv[index + 1];
}

if (import.meta.main) {
  const configPath = option('--config');
  const parts = (option('--parts') ?? '').split(',').filter(Boolean);
  if (!configPath || parts.length === 0) {
    console.error(
      `Usage: bun .claude/skills/project-setup/install.ts --config <setup.json> --parts ${PARTS.join(',')} [--replace <path>] [--dry-run]`,
    );
    process.exit(1);
  }
  const setup = JSON.parse(readFileSync(configPath, 'utf8')) as Setup;
  const wrong = problems(setup, parts);
  if (wrong.length > 0) {
    console.error(wrong.join('\n'));
    process.exit(1);
  }
  const dryRun = process.argv.includes('--dry-run');
  const replace = process.argv.flatMap((arg, index) =>
    arg === '--replace' ? [process.argv[index + 1] ?? ''] : [],
  );
  const outcome = install(process.cwd(), setup, parts as Part[], {
    dryRun,
    replace,
  });
  for (const path of outcome.written)
    console.log(`${dryRun ? 'Would write' : 'Wrote'} ${path}`);
  if (outcome.same.length > 0)
    console.log(`${outcome.same.length} files were already in place.`);
  if (outcome.kept.length > 0)
    console.log(
      `\nKept as they are, because this repository has its own version. Compare each one and merge by hand:\n  ${outcome.kept.join('\n  ')}`,
    );
  // Filled-in names change line lengths, so let the formatter settle them.
  const code = outcome.written.filter((path) => /\.(ts|json)$/.test(path));
  if (!dryRun && code.length > 0)
    Bun.spawnSync(
      [
        'bunx',
        'biome',
        'check',
        '--write',
        '--diagnostic-level=error',
        ...code,
      ],
      {
        stderr: 'inherit',
        stdout: 'ignore',
      },
    );
  console.log('\nNext:');
  for (const folder of folders(parts as Part[], setup))
    for (const step of NEXT[folder] ?? []) console.log(`- ${step}`);
}
