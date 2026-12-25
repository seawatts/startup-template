#!/usr/bin/env bun
// `bun sdk:version X.Y.Z`: gives the contract, the SDK and the CLI a new
// version together, records each operation's shape as released, and opens
// the changelog's entry for it. Merging that change publishes the packages
// (.github/workflows/sdk-publish.yml, when SDK_PUBLISH is enabled).
//
// A changed or removed operation breaks callers, so it needs a new major
// version (a new minor while the major is 0); an added one a new minor.

import {
  compare,
  contractVersion,
  fingerprints,
  readReleased,
  releasedPath,
  versionedPackages,
} from './released';

const root = `${import.meta.dir}/../..`;
const next = process.argv[2];
const parse = (version: string) => version.split('.').map(Number);
if (!next || !/^\d+\.\d+\.\d+$/.test(next)) {
  console.error('Usage: bun sdk:version X.Y.Z');
  process.exit(1);
}

// The three move together; the newest of them is the one to pass.
const versions = await Promise.all(
  versionedPackages.map(
    async (path) =>
      (await Bun.file(`${root}/${path}`).json()).version as string,
  ),
);
const byAge = (a: string, b: string) => {
  const [x, y] = [parse(a), parse(b)];
  for (let index = 0; index < 3; index++)
    if ((x[index] ?? 0) !== (y[index] ?? 0))
      return (x[index] ?? 0) - (y[index] ?? 0);
  return 0;
};
const current = versions.sort(byAge).at(-1) ?? (await contractVersion());
const [major = 0, minor = 0, patch = 0] = parse(current);
const [nextMajor = 0, nextMinor = 0, nextPatch = 0] = parse(next);
const newer =
  nextMajor > major ||
  (nextMajor === major &&
    (nextMinor > minor || (nextMinor === minor && nextPatch > patch)));
if (!newer) {
  console.error(`${next} is not newer than ${current}.`);
  process.exit(1);
}

const now = fingerprints();
const { added, changed, removed } = compare(await readReleased(), now);
const breaking = changed.length > 0 || removed.length > 0;
const bumpsMajor =
  major === 0 ? nextMinor > minor || nextMajor > 0 : nextMajor > major;
const bumpsMinor = nextMajor > major || nextMinor > minor;
if (breaking && !bumpsMajor) {
  console.error(
    `${[...changed, ...removed].join(', ')} changed or went away: that needs ${major === 0 ? 'a new minor while the major is 0' : 'a new major version'}.`,
  );
  process.exit(1);
}
if (added.length && !bumpsMinor) {
  console.error(`${added.join(', ')} are new: that needs a new minor version.`);
  process.exit(1);
}

for (const path of versionedPackages) {
  const file = Bun.file(`${root}/${path}`);
  const text = await file.text();
  await Bun.write(
    file,
    text.replace(/"version": "[^"]+"/, `"version": "${next}"`),
  );
}
await Bun.write(
  releasedPath,
  `${JSON.stringify({ operations: now, version: next }, null, 2)}\n`,
);

const changelog = Bun.file(`${root}/docs/sdk-changelog.md`);
const lines = [
  `## ${next}`,
  '',
  ...added.map((id) => `- Added \`${id}\`.`),
  ...changed.map(
    (id) => `- Changed \`${id}\`: describe what callers must change.`,
  ),
  ...removed.map((id) => `- Removed \`${id}\`.`),
  ...(added.length + changed.length + removed.length
    ? []
    : ['- Describe what changed for callers.']),
  '',
];
const existing = (await changelog.exists())
  ? await changelog.text()
  : '# SDK changelog\n\nWhat changed in the public API, the SDK and the CLI, newest first.\n\n';
const [head, ...rest] = existing.split(/\n(?=## )/);
await Bun.write(
  changelog,
  [head?.trimEnd(), '', lines.join('\n'), ...rest].join('\n'),
);
console.log(
  `${current} → ${next}. Write the changelog entry in docs/sdk-changelog.md, then commit.`,
);
