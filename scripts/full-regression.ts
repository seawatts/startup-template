// The scheduled full regression: every check, whatever changed, against
// current main. A Claude session runs it on a schedule instead of GitHub
// Actions (docs/agents/routines.md).
//
//   bun regression
import { step, testDatabases } from './checks/core';
import { ALWAYS, CHECKS } from './checks/list';

const started = Date.now();
const present = CHECKS.filter((check) => check.present?.() !== false);
const databases = present.some((check) => check.needsDatabase)
  ? await testDatabases()
  : [];

for (const { command, env, label } of ALWAYS) step(label, command, { env });
for (const check of present) {
  if (check.needsDatabase && databases.length === 0) {
    console.error(
      `${check.label} needs Postgres 16 or 17, or TEST_POSTGRES_ADMIN_URL set to a disposable local one.`,
    );
    process.exit(1);
  }
  for (const { command, env, label } of check.steps(
    check.needsDatabase ? databases : [],
  ))
    step(label, command, { env });
}
// What lets premerge say "unchanged": each check opens only the files its
// rule lists (scripts/checks/list.ts). Linux only.
if (Bun.which('strace'))
  step('Audit of what each check reads', ['bun', 'scripts/checks/audit.ts']);
else console.info('Audit of what each check reads skipped: no strace here.');

console.info(
  `Full regression passed in ${Math.round((Date.now() - started) / 1000)}s.`,
);
