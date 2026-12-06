/// <reference types="bun" />
// Read-only report of existing Vercel Build Output API function directories.
// Run after an existing vercel build; never deploys or rebuilds anything.
import { readdir, lstat } from 'node:fs/promises';
import { join, resolve, relative } from 'node:path';

const root = resolve(process.argv[2] ?? '.vercel/output/functions');

async function size(path: string): Promise<number> {
  const stat = await lstat(path);
  // Do not follow links outside the artifact or count linked targets twice.
  if (stat.isSymbolicLink()) return 0;
  if (!stat.isDirectory()) return stat.isFile() ? stat.size : 0;
  let total = 0;
  for (const entry of await readdir(path)) total += await size(join(path, entry));
  return total;
}

async function functions(path: string): Promise<string[]> {
  const result: string[] = [];
  for (const entry of await readdir(path, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const child = join(path, entry.name);
    if (entry.name.endsWith('.func')) result.push(child);
    else result.push(...await functions(child));
  }
  return result;
}

const rows = [];
for (const path of await functions(root)) {
  const bytes = await size(path);
  const children = [];
  for (const name of await readdir(path)) {
    children.push({ name, bytes: await size(join(path, name)) });
  }
  children.sort((a, b) => b.bytes - a.bytes);
  rows.push({ function: relative(root, path), bytes, largestEntries: children.slice(0, 5) });
}
if (!rows.length) throw new Error('No .func directories found in ' + root);
rows.sort((a, b) => b.bytes - a.bytes);
console.log(JSON.stringify({
  measurement: 'local uncompressed regular-file bytes; symlinks excluded; not billed storage',
  totalBytes: rows.reduce((sum, row) => sum + row.bytes, 0),
  functions: rows,
}, null, 2));
