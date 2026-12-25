// Proves the rules in list.ts: runs a check under strace and fails when it
// opened a tracked file that `reads` says it doesn't read, since a change to
// that file would then wrongly count as "unchanged". The full regression runs
// it over every check; it needs Linux and strace.
//
//   bun scripts/checks/audit.ts [check name]...
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cleanTree, output, stepEnv, testDatabases } from './core';
import { CHECKS, type Check } from './list';

/** The repository files a trace shows opened, folders and failures left out. */
export function openedFiles(trace: string, root: string): string[] {
  const opened = new Set<string>();
  for (const line of trace.split('\n')) {
    if (line.includes('O_DIRECTORY')) continue;
    const path = line.match(/= \d+<([^>]+)>\s*$/)?.[1];
    if (path?.startsWith(`${root}/`)) opened.add(path.slice(root.length + 1));
  }
  return [...opened].sort();
}

/** Tracked files the check opened that its rule says it doesn't read. */
export const unlisted = (
  check: Check,
  opened: string[],
  tracked: Set<string>,
) => opened.filter((path) => tracked.has(path) && !check.reads(path));

if (import.meta.main) {
  if (!Bun.which('strace')) {
    console.error('Install strace (apt-get install strace) to audit.');
    process.exit(1);
  }
  // Git reads every changed file again, so a dirty tree looks like opens.
  if (!cleanTree()) {
    console.error('Commit or stash your changes, then audit.');
    process.exit(1);
  }
  const named = process.argv.slice(2);
  const root = output(['git', 'rev-parse', '--show-toplevel']);
  const tracked = new Set(output(['git', 'ls-files', '-z']).split('\0'));
  let failed = false;
  for (const check of CHECKS) {
    if (named.length > 0 && !named.includes(check.name)) continue;
    if (check.present?.() === false) continue;
    const databases = check.needsDatabase ? await testDatabases() : [];
    const folder = mkdtempSync(join(tmpdir(), 'seawatts-audit-'));
    const opened = new Set<string>();
    let code = 0;
    for (const [index, step] of check.steps(databases).entries()) {
      const trace = join(folder, `trace-${index}`);
      const flags = ['-f', '-qq', '-y', '-s', '0', '-e', 'trace=open,openat'];
      code ||= await Bun.spawn(
        ['strace', ...flags, '-o', trace, ...(step.audit ?? step.command)],
        { env: step.env ?? stepEnv(), stderr: 'ignore', stdout: 'ignore' },
      ).exited;
      for (const path of openedFiles(await Bun.file(trace).text(), root))
        opened.add(path);
    }
    rmSync(folder, { recursive: true });
    const missed = unlisted(check, [...opened], tracked);
    if (code === 0 && opened.size > 0 && missed.length === 0) {
      console.info(`✓ ${check.name} opens only files its rule lists`);
      continue;
    }
    failed = true;
    console.error(
      missed.length > 0
        ? `✘ ${check.name} opened files its rule in list.ts leaves out:\n  ${missed.join('\n  ')}`
        : `✘ ${check.name} ${code === 0 ? 'opened nothing: the trace is broken' : `exited with ${code}`}`,
    );
  }
  if (failed) process.exit(1);
}
