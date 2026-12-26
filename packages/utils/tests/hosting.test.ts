import { expect, test } from 'bun:test';
import { building, inProduction, publicOrigins, release } from '../src/hosting';

test('only a production host counts as production', () => {
  expect(inProduction({ VERCEL_ENV: 'production' })).toBe(true);
  expect(inProduction({ SEACLOUD_COMMIT: 'abc' })).toBe(true);
  expect(inProduction({ VERCEL_ENV: 'preview' })).toBe(false);
  expect(inProduction({ NODE_ENV: 'production' })).toBe(false);
});

test('a running server is never taken for a build', () => {
  expect(building({ NEXT_PHASE: 'phase-production-build' })).toBe(true);
  expect(building({ NEXT_PHASE: 'phase-production-server' })).toBe(false);
  expect(building({})).toBe(false);
});

test('the release is the short commit of either host', () => {
  const commit = '0123456789abcdef';
  expect(release({ VERCEL_GIT_COMMIT_SHA: commit })).toBe('0123456789ab');
  expect(release({ SEACLOUD_COMMIT: commit })).toBe('0123456789ab');
  expect(release({})).toBeUndefined();
});

test('the addresses come from the settings, the pages first', () => {
  expect(
    publicOrigins({
      APP_URL: 'https://a.example/x, https://b.example',
      BETTER_AUTH_URL: 'https://c.example/',
    }),
  ).toEqual(['https://a.example', 'https://b.example', 'https://c.example']);
  expect(publicOrigins({ BETTER_AUTH_URL: 'nonsense' })).toEqual([]);
});
