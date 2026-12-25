// The core checks a push needs, shared by the pre-push hook and
// `bun premerge`. Each one runs on its own, one after another: the typecheck,
// the unit suite and a build each use every core, so they never run beside
// each other.
import { chmodSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir, totalmem } from 'node:os';
import { join } from 'node:path';
import { testPostgres } from './test-postgres';
import { verbose } from './verbose';

// Git runs a hook with GIT_DIR (and friends) pointing at the repository.
// Tests that make throwaway repositories would inherit them and write into
// the branch being pushed, so every step runs without them.
const repositoryLocators = new Set([
  'GIT_ALTERNATE_OBJECT_DIRECTORIES',
  'GIT_COMMON_DIR',
  'GIT_DIR',
  'GIT_INDEX_FILE',
  'GIT_OBJECT_DIRECTORY',
  'GIT_PREFIX',
  'GIT_WORK_TREE',
]);
export const stepEnv = (extra: Record<string, string | undefined> = {}) => ({
  ...Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !repositoryLocators.has(key)),
  ),
  ...extra,
});

// Checks print one line per step and keep the step's own output in a log
// file, shown (its last lines) only when the step fails: a passing premerge
// used to print about 450 lines, which a Claude thread then reads. Set
// SEAWATTS_VERBOSE=enabled to stream every step's output as before.
export const logsDirectory = () => join(receiptsDirectory(), 'logs');
const FAILURE_LINES = 80;

export function step(
  label: string,
  command: string[],
  options: { cwd?: string; env?: Record<string, string | undefined> } = {},
) {
  const loud = verbose();
  if (loud) console.info(`\n▶ ${label}\n$ ${command.join(' ')}`);
  const started = Date.now();
  const result = Bun.spawnSync(command, {
    cwd: options.cwd,
    env: options.env ?? stepEnv(),
    stderr: loud ? 'inherit' : 'pipe',
    stdout: loud ? 'inherit' : 'pipe',
  });
  const seconds = Math.round((Date.now() - started) / 1000);
  if (result.exitCode !== 0) {
    if (!loud) {
      const text = `${result.stdout?.toString() ?? ''}${result.stderr?.toString() ?? ''}`;
      mkdirSync(logsDirectory(), { recursive: true });
      const log = join(
        logsDirectory(),
        `${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now()}.log`,
      );
      writeFileSync(log, `$ ${command.join(' ')}\n${text}`);
      const lines = text.trimEnd().split('\n');
      console.error(
        `\n$ ${command.join(' ')}\n${lines.slice(-FAILURE_LINES).join('\n')}`,
      );
      console.error(
        `(last ${Math.min(FAILURE_LINES, lines.length)} of ${lines.length} lines; full log: ${log})`,
      );
    }
    console.error(`\n✘ ${label} failed (${seconds}s). Fix it, then try again.`);
    process.exit(result.exitCode ?? 1);
  }
  console.info(`✓ ${label} (${seconds}s)`);
  return seconds;
}

export function output(command: string[]) {
  const result = Bun.spawnSync(command, {
    env: stepEnv(),
    stderr: 'pipe',
    stdout: 'pipe',
  });
  return result.exitCode === 0 ? result.stdout.toString().trim() : '';
}

// Receipts: a clean tree that passed the core checks leaves an empty file
// named by its tree hash, so the next push of the same tree (normally right
// after `bun premerge`) skips them. A changed tree has a new hash.
export const receiptsDirectory = () =>
  process.env.SEAWATTS_RECEIPTS_DIR ?? join(tmpdir(), 'seawatts-checked-trees');

export function cleanTree() {
  if (output(['git', 'status', '--porcelain', '--untracked-files=all']))
    return undefined;
  const tree = output(['git', 'rev-parse', 'HEAD^{tree}']);
  return /^[a-f0-9]{40}$/.test(tree) ? tree : undefined;
}

export const hasReceipt = (tree: string | undefined) =>
  tree !== undefined &&
  process.env.SEAWATTS_RECHECK !== 'enabled' &&
  existsSync(join(receiptsDirectory(), tree));

export async function writeReceipt(
  tree: string | undefined,
  keys: string[] = [],
) {
  if (!tree) return;
  mkdirSync(receiptsDirectory(), { recursive: true });
  await Bun.write(
    join(receiptsDirectory(), tree),
    `${JSON.stringify({ at: new Date().toISOString(), bun: Bun.version, keys })}\n`,
  );
}

/** The keys (inputs.ts) premerge proved for a tree, none without a receipt. */
export async function receiptKeys(tree: string | undefined): Promise<string[]> {
  if (!tree) return [];
  const receipt = Bun.file(join(receiptsDirectory(), tree));
  if (!(await receipt.exists())) return [];
  return ((await receipt.json()) as { keys?: string[] }).keys ?? [];
}

/** Test processes at once: a core and about 2 GB each, eight at most. */
export const testProcesses = () =>
  Math.max(
    1,
    Math.min(8, availableParallelism(), Math.floor(totalmem() / 1024 ** 3 / 2)),
  );

/**
 * The databases a check with `needsDatabase` uses, one server per test
 * process: this machine's own throwaway ones (test-postgres.ts), or the one
 * TEST_POSTGRES_ADMIN_URL names where Postgres 16 isn't installed. One server
 * takes one test process, since the tests share its roles.
 */
export async function testDatabases(): Promise<string[]> {
  const own = await testPostgres(testProcesses());
  if (own) return own;
  const named = process.env.TEST_POSTGRES_ADMIN_URL;
  return named ? [named] : [];
}

/** Per-file durations, so the longest files start first; made on demand. */
const TIMINGS = join(import.meta.dir, 'test-timings.json');

/**
 * `bun test` over these folders, several files at once where this Bun can
 * (each in a fresh module registry, so a file's `mock.module` never reaches
 * another), one after another where it can't.
 */
export function testCommand(
  folders: string[],
  processes = testProcesses(),
): string[] {
  const help = Bun.spawnSync(['bun', 'test', '--help']);
  const parallel = `${help.stdout}${help.stderr}`.includes('--parallel');
  return [
    'bun',
    'test',
    // A busy machine is not a failing test: Bun's own limit is 5 seconds.
    '--timeout=30000',
    ...(parallel ? [`--parallel=${processes}`] : []),
    ...(parallel && existsSync(TIMINGS) ? [`--timings=${TIMINGS}`] : []),
    ...folders,
  ];
}

// gitleaks, the engine behind `infisical scan`, pinned and checked against
// its published SHA-256, cached under the receipts folder when no local binary is installed.
const gitleaks = {
  sha256: {
    darwin_arm64:
      'b40ab0ae55c505963e365f271a8d3846efbc170aa17f2607f13df610a9aeb6a5',
    darwin_x64:
      'dfe101a4db2255fc85120ac7f3d25e4342c3c20cf749f2c20a18081af1952709',
    linux_arm64:
      'e4a487ee7ccd7d3a7f7ec08657610aa3606637dab924210b3aee62570fb4b080',
    linux_x64:
      '551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb',
  } as Record<string, string>,
  version: '8.30.1',
};

async function gitleaksBinary() {
  const platform = `${process.platform}_${process.arch === 'arm64' ? 'arm64' : 'x64'}`;
  const sha256 = gitleaks.sha256[platform];
  if (!sha256) throw new Error(`No pinned gitleaks build for ${platform}`);
  const directory = join(receiptsDirectory(), `gitleaks-${gitleaks.version}`);
  const binary = join(directory, 'gitleaks');
  if (existsSync(binary)) return binary;
  mkdirSync(directory, { recursive: true });
  const archive = `gitleaks_${gitleaks.version}_${platform}.tar.gz`;
  const response = await fetch(
    `https://github.com/gitleaks/gitleaks/releases/download/v${gitleaks.version}/${archive}`,
  );
  if (!response.ok)
    throw new Error(`gitleaks download: HTTP ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  const digest = new Bun.CryptoHasher('sha256').update(bytes).digest('hex');
  if (digest !== sha256)
    throw new Error('gitleaks archive does not match its published SHA-256');
  const path = join(directory, archive);
  await Bun.write(path, bytes);
  step('Unpack gitleaks', ['tar', '-xzf', path, '-C', directory, 'gitleaks']);
  chmodSync(binary, 0o755);
  return binary;
}

// Scans the commits being pushed (base..HEAD), never the whole history.
export async function secretScan(base: string) {
  const range = `--log-opts=${base}..HEAD`;
  step('Secret scan of the commits being pushed (gitleaks)', [
    Bun.which('gitleaks') ?? (await gitleaksBinary()),
    'git',
    '--redact',
    '--no-banner',
    '--exit-code',
    '1',
    range,
    '.',
  ]);
}

export function mergeBase() {
  output(['git', 'fetch', '--quiet', 'origin', 'main']);
  return output(['git', 'merge-base', 'HEAD', 'origin/main']) || 'origin/main';
}
