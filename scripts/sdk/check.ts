#!/usr/bin/env bun
// `bun sdk:check`: what can be checked about the public interfaces before a
// push (docs/agents/interfaces.md).
//
// 1. No released operation changed shape or went away without a new
//    version (released-operations.json, made by `bun sdk:version`).
// 2. Nothing that ships to npm or describes the API cites an issue number
//    or the repository (docs/agents/public-references.md).
// 3. Every operation reads as words and has an object input.

import { describeOperations } from '@seawatts/api-contracts/describe';
import {
  compare,
  contractVersion,
  fingerprints,
  readReleased,
} from './released';

const root = `${import.meta.dir}/../..`;
const problems: string[] = [];

const released = await readReleased();
const version = await contractVersion();
const { added, changed, removed } = compare(released, fingerprints());
if (version === released.version && (changed.length || removed.length))
  problems.push(
    `The contract is still ${version} but released operations changed (${[...changed, ...removed].join(', ')}). Run \`bun sdk:version <next>\`.`,
  );
if (added.length)
  console.log(
    `New since ${released.version}: ${added.join(', ')} (they ship with the next \`bun sdk:version\`).`,
  );

// Public copy: what ships to npm, and the API's own words.
const reference = /(^|[\s(])#\d{2,}\b|github\.com\/seawatts\/(?!seawatts\b)/;
const shipped = [
  'packages/api-contracts/src/**/*.ts',
  'packages/api-contracts/README.md',
  'packages/sdk/src/**/*.ts',
  'packages/sdk/README.md',
  'docs/sdk-changelog.md',
];
for (const pattern of shipped)
  for await (const path of new Bun.Glob(pattern).scan({ cwd: root })) {
    const lines = (await Bun.file(`${root}/${path}`).text()).split('\n');
    lines.forEach((line, index) => {
      if (reference.test(line))
        problems.push(
          `${path}:${index + 1} cites the repository: ${line.trim()}`,
        );
    });
  }
for (const operation of describeOperations()) {
  const words = `${operation.title} ${operation.description}`;
  if (reference.test(words))
    problems.push(`${operation.id}'s description cites the repository.`);
  if (operation.inputSchema.type !== 'object')
    problems.push(`${operation.id} must take an object input.`);
}

if (problems.length) {
  for (const problem of problems) console.error(`✗ ${problem}`);
  process.exit(1);
}
console.log(
  `✓ ${describeOperations().length} operations match release ${released.version}${version !== released.version ? ` (version ${version} pending)` : ''}.`,
);
