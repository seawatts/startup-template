// The checks a merge needs, in the order they run. This is the one file to
// edit when the project gains or loses a check: premerge, the pre-push hook,
// the full regression and the audit all read it.
//
// `reads` says which files a check reads, so a check whose files all match a
// commit where it passed is not run again (inputs.ts). A file no rule names
// is read by every check: leaving one out has to be said, with a reason that
// holds. `bun scripts/checks/audit.ts` proves the rules on Linux.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { stepEnv, testCommand } from './core';

export type Step = {
  /** Run by the audit in place of `command`, where a cache would hide reads. */
  audit?: string[];
  command: string[];
  env?: Record<string, string | undefined>;
  label: string;
};

export type Check = {
  label: string;
  /** Lower case and dashes: it goes in the merge commit with the check's key. */
  name: string;
  /** Needs the throwaway Postgres servers (test-postgres.ts). */
  needsDatabase?: boolean;
  /** Whether this repository has what the check builds. Yes when left out. */
  present?: () => boolean;
  reads: (path: string) => boolean;
  /** `databases` holds one admin address per test process, or nothing. */
  steps: (databases: string[]) => Step[];
};

const ROOT = join(import.meta.dir, '../..');

/** The checks themselves: a change to how they run proves nothing old. */
const GATE = /^scripts\/(?:checks\/|pre-merge\.ts$|check-deploy\.ts$)/;

/** What turbo, Bun and SwiftPM read of every folder, whatever they build. */
const EVERY_FOLDER = /(?:^|\/)(?:\.gitignore|package\.json)$/;

/** Guides, agent files and workflows: no app code reads them. */
const GUIDES =
  /^(?:docs\/agents\/|\.claude\/|\.cursor\/|\.github\/|[^/]+\.md$|LICENSE$)/;

const WEB_CODE = /^(?:apps\/(?!ios\/)|packages\/|tooling\/)/;

/** iPhone files that TypeScript or the app's own tests may read. */
const IPHONE_FILES_APP_TESTS_READ =
  /^apps\/ios\/scripts\/|\.xcassets\/|\.(?:[cm]?[jt]sx?|json)$/;

/** Wraps a check's own rule with the ones every check shares. */
const rule = (own: (path: string) => boolean) => (path: string) => {
  if (GATE.test(path) || EVERY_FOLDER.test(path)) return true;
  // The scripts/ tests always run (ALWAYS), so scripts/ proves nothing here.
  if (GUIDES.test(path) || path.startsWith('scripts/')) return false;
  return own(path);
};

/**
 * Tests that pass from a clean checkout. Add a folder or a file once
 * `bun test ./<path>` passes with no `.env`. Files that need a migrated
 * database read TEST_POSTGRES_URL, which the unit preload makes on the
 * throwaway servers (tooling/testing/src/unit-env.ts).
 */
const TESTS = [
  './apps/chrome-extension',
  './apps/server',
  './apps/web-app',
  './packages/api',
  './packages/auth',
  './packages/db',
  './packages/sdk',
  './packages/stripe',
];

/** The Swift package that holds the app's logic, tested without a simulator. */
const KIT = 'apps/ios/Packages/SeawattsKit';

export const CHECKS: Check[] = [
  {
    label: 'Typecheck',
    name: 'typecheck',
    // The scripts package is typechecked too (scripts/tsconfig.json).
    reads: (path) =>
      /^scripts\/.*\.tsx?$|^scripts\/tsconfig\.json$/.test(path) ||
      rule((path) => !path.startsWith('apps/ios/'))(path),
    steps: () => [
      {
        audit: ['bun', 'run', 'typecheck:ci', '--force'],
        command: ['bun', 'run', 'typecheck:ci'],
        env: stepEnv({ TURBO_DAEMON: 'false' }),
        label: 'Typecheck',
      },
    ],
  },
  {
    label: 'App tests',
    name: 'app-tests',
    // The migrations are applied to a fresh database and the role and
    // row-level security rules read back (packages/db isolation.test.ts).
    needsDatabase: true,
    reads: rule(
      (path) =>
        !path.startsWith('apps/ios/') || IPHONE_FILES_APP_TESTS_READ.test(path),
    ),
    steps: (databases) => [
      {
        command: testCommand(TESTS, databases.length || undefined),
        env: stepEnv(
          databases.length > 0
            ? { TEST_POSTGRES_ADMIN_URLS: databases.join(',') }
            : {},
        ),
        label: 'App tests',
      },
    ],
  },
  {
    label: 'SeawattsKit tests',
    name: 'kit',
    present: () => existsSync(join(ROOT, KIT)),
    reads: rule(
      (path) =>
        !WEB_CODE.test(path) &&
        (!path.startsWith('apps/ios/') ||
          /^apps\/ios\/(?:Packages|scripts)\//.test(path)),
    ),
    steps: () => [{ command: ['bun', 'ios:kit'], label: 'SeawattsKit tests' }],
  },
  // The build writes the public pages and then starts the finished app from
  // an empty folder and asks every kind of address (scripts/check-build.ts),
  // so a package it left out or a page that fails to render stops the merge.
  // Placeholder settings: nothing here reaches a service.
  {
    label: 'Web build',
    name: 'web',
    reads: rule((path) => !path.startsWith('apps/ios/')),
    steps: () => [
      {
        command: ['bun', 'run', '--cwd', 'apps/web-app', 'build'],
        env: stepEnv({
          BETTER_AUTH_SECRET: 'placeholder-for-the-build-check-only',
          CI: '1',
          GOOGLE_CLIENT_ID: 'placeholder',
          GOOGLE_CLIENT_SECRET: 'placeholder',
          NEXT_PUBLIC_APP_ENV: 'development',
          NEXT_PUBLIC_POSTHOG_HOST: 'http://127.0.0.1:9',
          NEXT_PUBLIC_POSTHOG_KEY: 'placeholder',
          NEXT_PUBLIC_SUPABASE_ANON_KEY: 'placeholder',
          NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:9',
          POSTGRES_URL: 'postgres://placeholder@127.0.0.1:9/none',
        }),
        label: 'Web build',
      },
    ],
  },
];

/** Quick checks over the whole repository, run every time. */
export const ALWAYS: Step[] = [
  {
    command: ['bunx', 'biome', 'ci', '--diagnostic-level=error'],
    label: 'Format and lint (Biome)',
  },
  {
    command: ['bun', 'sdk:check'],
    label: 'Released operations unchanged (sdk:check)',
  },
  {
    command: testCommand(['./scripts']),
    label: 'Scripts and guard tests (scripts/)',
  },
];
