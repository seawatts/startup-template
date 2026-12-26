import { expect, test } from 'bun:test';
import { addressesOf } from '../src/http/oauth';
import { fromOtherSite } from '../src/http/origins';

const env = {
  BETTER_AUTH_URL: 'https://links.example.com',
} as unknown as NodeJS.ProcessEnv;
const save = (origin: string) =>
  new Request('http://0.0.0.0:3000/api/rpc/links/create', {
    headers: { origin },
    method: 'POST',
  });

test('behind a proxy, a save from the app itself is let through', () => {
  expect(fromOtherSite(save('https://links.example.com'), env)).toBe(false);
});

test("a neighbour's page is still refused", () => {
  expect(fromOtherSite(save('https://other.example.com'), env)).toBe(true);
  expect(fromOtherSite(save('null'), env)).toBe(true);
});

test('AI apps are told the public address, not the inside one', () => {
  expect(addressesOf(save('https://links.example.com'), env).issuer).toBe(
    'https://links.example.com',
  );
});
