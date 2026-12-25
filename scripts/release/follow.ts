// Tells the thread that merged whether production took its change. Every
// release starts from a merge and every merge goes through `bun pr:merge`,
// so a failed release always has a thread to say so in the project, with no
// schedule (docs/agents/production.md).
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { gh, REPO } from '../github';
import { failedUpload } from './failed-upload';

export type ReleaseRun = {
  conclusion: string | null;
  created_at: string;
  head_sha: string;
  html_url: string;
  status: string;
};

/** The issue report.sh keeps open while main's release fails. */
const TITLE = 'Production release is failing';
const TELL = 'Say so in the project now, then fix it.';
const LIMIT_MS = 20 * 60_000;
const WORKFLOW = join(
  import.meta.dir,
  '../../.github/workflows/production.yml',
);

export type Outcome = { ok: boolean; message: string } | 'wait';

/**
 * Where the release of `commit` stands. GitHub cancels a queued run when a
 * newer merge arrives; every release ships all of main, so the newer run then
 * answers for this commit too.
 */
export function releaseOutcome(commit: string, runs: ReleaseRun[]): Outcome {
  const oldestFirst = runs.toSorted((a, b) =>
    a.created_at.localeCompare(b.created_at),
  );
  const own = oldestFirst.findIndex((run) => run.head_sha === commit);
  if (own < 0) return 'wait';
  const run = oldestFirst
    .slice(own)
    .find((candidate) => candidate.conclusion !== 'cancelled');
  if (!run) {
    // Cancelled with nothing after it: by hand, or a newer run is on its way.
    return 'wait';
  }
  if (run.status !== 'completed') return 'wait';
  return run.conclusion === 'success'
    ? { message: `Production has it: ${run.html_url}`, ok: true }
    : {
        message: `✘ The production release failed (${run.conclusion}): ${run.html_url}\n${TELL}`,
        ok: false,
      };
}

/** Waits for the release of `commit` to end. */
export async function followRelease(
  commit: string,
): Promise<{ ok: boolean; message: string }> {
  if (!existsSync(WORKFLOW))
    return {
      message: 'No release workflow here: the host deploys main by itself.',
      ok: true,
    };
  const start = Date.now();
  while (Date.now() - start < LIMIT_MS) {
    const { workflow_runs } = gh<{ workflow_runs: ReleaseRun[] }>([
      `${REPO}/actions/workflows/production.yml/runs?branch=main&per_page=30`,
    ]);
    const outcome = releaseOutcome(commit, workflow_runs);
    if (outcome !== 'wait') return outcome;
    await new Promise((resolve) => setTimeout(resolve, 10_000));
  }
  return {
    message: `✘ The production release of ${commit.slice(0, 8)} hasn't finished after 20 minutes. ${TELL}`,
    ok: false,
  };
}

/** What already fails, for the next thread that merges to pass on. */
export function standingFailures(): string[] {
  const issues = gh<{ html_url: string; title: string }[]>([
    `${REPO}/issues?state=open&creator=${encodeURIComponent('github-actions[bot]')}&per_page=50`,
  ]);
  const upload = failedUpload();
  return [
    ...issues
      .filter((issue) => issue.title === TITLE)
      .map((issue) => `✘ ${TITLE} already: ${issue.html_url}\n${TELL}`),
    ...(upload
      ? [`✘ The last TestFlight upload failed: ${upload}\n${TELL}`]
      : []),
  ];
}
