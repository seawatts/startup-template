import { spawnSync } from 'node:child_process';

/** On the commit whose TestFlight upload failed last, with the reason as its
 * message (scripts/ios-testflight-mac.ts). No iPhone app, no tag. */
export const FAILED_TAG = 'testflight-failed';

function git(args: string[]): string {
  const result = spawnSync('git', args, { encoding: 'utf8' });
  if (result.status !== 0)
    throw new Error(`git ${args.join(' ')} failed: ${result.stderr.trim()}`);
  return result.stdout.trim();
}

/** Why the last upload failed, or null when it didn't. */
export function failedUpload(): string | null {
  const ref = `refs/tags/${FAILED_TAG}`;
  if (!git(['ls-remote', '--tags', 'origin', ref])) return null;
  git(['fetch', '--quiet', '--force', 'origin', `+${ref}:${ref}`]);
  return git([
    'for-each-ref',
    '--format=%(*objectname:short) %(contents:subject)',
    ref,
  ]);
}
