import { expect, test } from 'bun:test';
import { externalPackages } from './check-traced-functions';

test('finds the packages a chunk leaves to the runtime and how it asks for each', () => {
  const chunk =
    'a.x("node:crypto",()=>require("node:crypto"));b.x("fs");c.y("shiki-3ef9a00b85c483d2");d.x("stripe-1a2b");d.x("stripe-1a2b");e.x("next/dist/server/x.external.js")';
  expect(externalPackages(chunk)).toEqual([
    { how: 'import', name: 'shiki-3ef9a00b85c483d2' },
    { how: 'require', name: 'stripe-1a2b' },
  ]);
});

test('skips strings that are not package names', () => {
  const chunk =
    'a.x("ReadableStream is locked");b.y("@vercel/oidc");c.x("jose/dist/browser")';
  expect(externalPackages(chunk)).toEqual([
    { how: 'import', name: '@vercel/oidc' },
    { how: 'require', name: 'jose/dist/browser' },
  ]);
});
