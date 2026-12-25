/**
 * Merges a pull request the way every thread does (docs/agents/merging.md):
 * squash, only at the commit checked out here, and only when its description
 * says which issue it belongs to. Afterwards every finished issue is closed
 * and every partly done one carries what is left, and it stays until the
 * release that merge started is live, so a failed one is never missed.
 *
 *   bun premerge && git push origin <branch> && bun pr:merge <number>
 *   bun pr:merge <number> --check    # read the description, merge nothing
 *
 * The description needs at least one of these, each on its own line:
 *
 *   Closes #12
 *   Refs #12: the Watch widget is left
 *   No issue: weekly changelog post
 */
import { spawnSync } from 'node:child_process';
import { cleanTree, output, receiptKeys } from './checks/core';
import { FOOTER, gh, REPO } from './github';
import { followRelease, standingFailures } from './release/follow';

export type Links = {
  /** Issues this finishes. */
  closes: number[];
  /** Issues this moves on, with what is still to do. */
  refs: { issue: number; left: string }[];
  /** Why it belongs to no issue. */
  none: string | null;
  problems: string[];
};

const CLOSING = /\b(?:close[sd]?|fix(?:es|ed)?|resolve[sd]?):?\s+#(\d+)/gi;
const LINE = /^[\s>*-]*/;

/** What a description says about its issues, code and HTML comments left out. */
export function readLinks(body: string): Links {
  const text = body
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/```[\s\S]*?```/g, '')
    .replace(/`[^`\n]*`/g, '');
  const closes = new Set<number>();
  const refs = new Map<number, string>();
  const problems: string[] = [];
  let none: string | null = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(LINE, '').trim();
    for (const [, issue] of line.matchAll(CLOSING)) closes.add(Number(issue));
    // GitHub closes only the first issue of "Closes #1, #2".
    if (
      /\b(?:close[sd]?|fix(?:es|ed)?|resolve[sd]?):?\s+#\d+\s*(?:,|and|&)\s*#\d+/i.test(
        line,
      )
    )
      problems.push(
        `"${line}" closes only the first issue: give each its own "Closes #N" line.`,
      );
    const ref = /^refs?\s+#(\d+)\s*(?:[:(]\s*(.*?)\)?)?\s*$/i.exec(line);
    if (ref) {
      const left = ref[2]?.trim() ?? '';
      if (left) refs.set(Number(ref[1]), left);
      else
        problems.push(
          `"${line}" doesn't say what is left: write "Refs #${ref[1]}: <what is still to do>", or "Closes #${ref[1]}" when nothing is.`,
        );
    }
    const reason = /^no issue:\s*(.+)$/i.exec(line);
    if (reason?.[1]) none = reason[1].trim();
  }
  for (const issue of closes) refs.delete(issue);
  if (closes.size + refs.size === 0 && !none && problems.length === 0)
    problems.push(
      'The description names no issue: add "Closes #N", "Refs #N: <what is left>" or "No issue: <why>" on its own line.',
    );
  return {
    closes: [...closes],
    none,
    problems,
    refs: [...refs].map(([issue, left]) => ({ issue, left })),
  };
}

/**
 * The squash commit's body: each commit's message, then the checks premerge
 * proved on these files, which the next premerge reads (checks/inputs.ts).
 */
export function squashBody(
  commits: { body: string; subject: string }[],
  keys: string[],
): string {
  const told = commits.map(({ body, subject }) =>
    commits.length === 1
      ? body.trim()
      : `* ${subject}\n\n${body.trim()}`.trim(),
  );
  // On the line after the last trailer, so git reads them as one block.
  return [told.join('\n\n'), ...keys.map((key) => `Checked: ${key}`)]
    .filter(Boolean)
    .join('\n');
}

/** This branch's own commits, oldest first, without merges of main. */
function branchCommits(): { body: string; subject: string }[] {
  return output([
    'git',
    'log',
    '--no-merges',
    '--reverse',
    '--format=%s%x1f%b%x1e',
    'origin/main..HEAD',
  ])
    .split('\x1e')
    .map((entry) => entry.trim().split('\x1f'))
    .filter(([subject]) => subject)
    .map(([subject = '', body = '']) => ({ body, subject }));
}

type Issue = { number: number; state: string; pull_request?: unknown };

const readIssue = (issue: number) => gh<Issue>([`${REPO}/issues/${issue}`]);

const comment = (issue: number, body: string) =>
  gh([`${REPO}/issues/${issue}/comments`, '-f', `body=${body}${FOOTER}`]);

function stop(lines: string[]): never {
  for (const line of lines) console.error(line);
  process.exit(1);
}

if (import.meta.main) {
  const [number, flag] = process.argv.slice(2);
  if (!/^\d+$/.test(number ?? '') || (flag && flag !== '--check'))
    stop(['usage: bun pr:merge <pull request number> [--check]']);
  const pull = gh<{
    body: string | null;
    draft: boolean;
    head: { sha: string };
    merge_commit_sha: string | null;
    merged: boolean;
  }>([`${REPO}/pulls/${number}`]);
  const links = readLinks(pull.body ?? '');
  const problems = [...links.problems];
  for (const issue of [...links.closes, ...links.refs.map((ref) => ref.issue)])
    if (readIssue(issue).pull_request)
      problems.push(`#${issue} is a pull request, not an issue.`);
  if (problems.length > 0) stop(problems);

  if (flag === '--check') {
    console.info('The description links its issues.');
    process.exit(0);
  }

  // Merged already means an earlier run stopped partway: finish the issues.
  let released = pull.merge_commit_sha;
  if (!pull.merged) {
    for (const line of standingFailures()) console.error(line);
    if (pull.draft)
      stop([`Pull request ${number} is a draft: mark it ready first.`]);
    const head = spawnSync('git', ['rev-parse', 'HEAD'], {
      encoding: 'utf8',
    }).stdout.trim();
    if (head !== pull.head.sha)
      stop([
        `Pull request ${number} is at ${pull.head.sha.slice(0, 8)}, this checkout at ${head.slice(0, 8)}: push first.`,
      ]);
    released = gh<{ sha: string }>([
      '-X',
      'PUT',
      `${REPO}/pulls/${number}/merge`,
      '-f',
      'merge_method=squash',
      '-f',
      `sha=${head}`,
      '-f',
      `commit_message=${squashBody(branchCommits(), await receiptKeys(cleanTree()))}`,
    ]).sha;
    console.info(`Merged pull request ${number}.`);
  }

  // GitHub closes linked issues itself a moment after the merge.
  for (const issue of links.closes) {
    let state = readIssue(issue).state;
    for (let wait = 0; state === 'open' && wait < 5; wait++) {
      await new Promise((resolve) => setTimeout(resolve, 2000));
      state = readIssue(issue).state;
    }
    if (state === 'open') {
      comment(issue, `Done in #${number}.`);
      gh([
        '-X',
        'PATCH',
        `${REPO}/issues/${issue}`,
        '-f',
        'state=closed',
        '-f',
        'state_reason=completed',
      ]);
    }
    console.info(`Issue ${issue} is closed.`);
  }
  if (!pull.merged)
    for (const { issue, left } of links.refs) {
      comment(issue, `Part of this merged in #${number}. Still to do: ${left}`);
      console.info(`Issue ${issue} stays open: ${left}`);
    }

  if (released) {
    console.info('Following the production release (about 3 minutes).');
    const release = await followRelease(released);
    if (!release.ok) stop([release.message]);
    console.info(release.message);
  }
}
