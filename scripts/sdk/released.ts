// The released shape of every public operation, so a change to one can't
// ship without a new version (docs/agents/interfaces.md, SDK releases).
//
// `packages/api-contracts/released-operations.json` holds the contract's
// version at the last `bun sdk:version` and a fingerprint per operation:
// a hash of its access, input and output JSON Schema. `bun sdk:check`
// compares it with the contract as it is now.

import { describeOperations } from '@seawatts/api-contracts/describe';

export const contractsDir = `${import.meta.dir}/../../packages/api-contracts`;
export const releasedPath = `${contractsDir}/released-operations.json`;

/** The packages that version together: the contract and what is built on it. */
export const versionedPackages = [
  'packages/api-contracts/package.json',
  'packages/sdk/package.json',
  'apps/cli/package.json',
];

export type Released = { version: string; operations: Record<string, string> };

function stable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value)
        // Words for people don't change the shape.
        .filter(([key]) => key !== 'description' && key !== 'title')
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, item]) => [key, stable(item)]),
    );
  return value;
}

export function fingerprints() {
  const found: Record<string, string> = {};
  for (const operation of describeOperations()) {
    const shape = JSON.stringify(
      stable({
        access: operation.access,
        input: operation.inputSchema,
        output: operation.outputSchema,
      }),
    );
    found[operation.id] = new Bun.CryptoHasher('sha256')
      .update(shape)
      .digest('hex')
      .slice(0, 16);
  }
  return Object.fromEntries(
    Object.entries(found).sort(([a], [b]) => a.localeCompare(b)),
  );
}

export async function readReleased(): Promise<Released> {
  return Bun.file(releasedPath).json();
}

export async function contractVersion(): Promise<string> {
  return (await Bun.file(`${contractsDir}/package.json`).json()).version;
}

/** What changed since the release: added, changed and removed operations. */
export function compare(released: Released, now: Record<string, string>) {
  const ids = (record: Record<string, string>) => Object.keys(record);
  return {
    added: ids(now).filter((id) => !(id in released.operations)),
    changed: ids(now).filter(
      (id) => id in released.operations && released.operations[id] !== now[id],
    ),
    removed: ids(released.operations).filter((id) => !(id in now)),
  };
}
