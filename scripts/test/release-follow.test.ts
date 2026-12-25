import { expect, test } from 'bun:test';
import { type ReleaseRun, releaseOutcome } from '../release/follow';

const run = (
  head_sha: string,
  minute: number,
  conclusion: string | null,
): ReleaseRun => ({
  conclusion,
  created_at: `2026-01-01T00:${String(minute).padStart(2, '0')}:00Z`,
  head_sha,
  html_url: `https://example.com/${head_sha}`,
  status: conclusion ? 'completed' : 'in_progress',
});

test('a release is followed until it ends', () => {
  expect(releaseOutcome('b', [])).toBe('wait');
  expect(releaseOutcome('b', [run('a', 1, 'success')])).toBe('wait');
  expect(releaseOutcome('b', [run('b', 2, null)])).toBe('wait');
  expect(releaseOutcome('b', [run('b', 2, 'success')])).toMatchObject({
    ok: true,
  });
});

test('a failed or timed out release is an error that names the run', () => {
  for (const conclusion of ['failure', 'timed_out', 'startup_failure'])
    expect(releaseOutcome('b', [run('b', 2, conclusion)])).toEqual({
      message: expect.stringContaining('https://example.com/b'),
      ok: false,
    });
});

test('a cancelled release is answered by the next one, never an older one', () => {
  const cancelled = run('b', 2, 'cancelled');
  expect(releaseOutcome('b', [run('a', 1, 'success'), cancelled])).toBe('wait');
  expect(releaseOutcome('b', [run('c', 3, null), cancelled])).toBe('wait');
  expect(
    releaseOutcome('b', [run('c', 3, 'failure'), cancelled]),
  ).toMatchObject({ ok: false });
  expect(
    releaseOutcome('b', [run('c', 3, 'success'), cancelled]),
  ).toMatchObject({ ok: true });
});
