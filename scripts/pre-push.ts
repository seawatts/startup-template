// Scan every pushed commit range, then typecheck unless it already passed on
// these files.
import { cleanTree, mergeBase, secretScan, step } from './checks/core';
import { readProof } from './checks/inputs';
import { CHECKS } from './checks/list';

await secretScan(mergeBase());
const clean = cleanTree() !== undefined;
const proof = readProof();
const typecheck = CHECKS.find((check) => check.name === 'typecheck');
if (!typecheck) throw new Error('scripts/checks/list.ts has no typecheck.');
if (clean && proof.unchanged(typecheck)) {
  console.info('· Typecheck: unchanged');
} else {
  for (const { command, env, label } of typecheck.steps([]))
    step(label, command, { env });
  if (clean) proof.passed(typecheck);
}
