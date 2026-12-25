/**
 * Keeps every open issue ready for a session that knows nothing about it
 * (docs/agents/issues.md).
 *
 *   bun issues:check                 # every open issue: what each one lacks
 *   bun issues:check 1450 1546       # only these
 *   bun issues:new "<title>" <body.md> bug,priority:p2,area:ios
 */
import { readFileSync } from 'node:fs';
import { FOOTER, gh, REPO } from './github';

/** The sections every issue has, in order. */
export const SECTIONS = [
  'Problem',
  'What we know',
  'Plan',
  'Done when',
] as const;

const STATUS =
  /^\*\*Status:\*\* (?:Ready|Backlog|Needs Chris: \S.*|Blocked: \S.*)$/m;
const RUNS_IN = /^\*\*Runs in:\*\* (?:cloud|Mac|cloud and Mac|browser)\b/m;

/** What an issue lacks before another session can pick it up. */
export function missingParts(issue: {
  body: string | null;
  labels: string[];
}): string[] {
  const body = (issue.body ?? '')
    .replace(/\r/g, '')
    .replace(/<!--[\s\S]*?-->/g, '');
  const missing: string[] = [];
  if (!STATUS.test(body)) missing.push('Status line');
  if (!RUNS_IN.test(body)) missing.push('Runs in line');
  const parts = body.split(/^## /m).slice(1);
  for (const section of SECTIONS) {
    const part = parts.find((text) => text.split('\n')[0]?.trim() === section);
    if (part === undefined) missing.push(section);
    else if (!part.split('\n').slice(1).join('\n').trim())
      missing.push(`${section} (empty)`);
  }
  const priorities = issue.labels.filter((name) =>
    name.startsWith('priority:'),
  );
  if (priorities.length !== 1) missing.push('one priority: label');
  if (!issue.labels.some((name) => name.startsWith('area:')))
    missing.push('an area: label');
  return missing;
}

type OpenIssue = {
  body: string | null;
  labels: { name: string }[];
  number: number;
  pull_request?: unknown;
  title: string;
  user: { login: string };
};

function openIssues(): OpenIssue[] {
  const found: OpenIssue[] = [];
  for (let page = 1; ; page++) {
    const read = gh<OpenIssue[]>([
      `${REPO}/issues?state=open&per_page=100&page=${page}`,
    ]);
    found.push(...read);
    if (read.length < 100) return found;
  }
}

function check(numbers: string[]) {
  // The release workflow opens and closes its own issue.
  const issues = numbers.length
    ? numbers.map((number) => gh<OpenIssue>([`${REPO}/issues/${number}`]))
    : openIssues().filter(
        (issue) =>
          !issue.pull_request &&
          issue.title !== 'Production release is failing',
      );
  let short = 0;
  for (const issue of issues) {
    const missing = missingParts({
      body: issue.body,
      labels: issue.labels.map((label) => label.name),
    });
    if (missing.length === 0) continue;
    short++;
    console.error(`#${issue.number} ${issue.title}: ${missing.join(', ')}`);
  }
  if (short > 0) process.exit(1);
  console.info(`All ${issues.length} issue(s) are ready to pick up.`);
}

function create([title, path, labelList]: string[]) {
  if (!title || !path || !labelList) {
    console.error('usage: bun issues:new "<title>" <body.md> <label,label>');
    process.exit(1);
  }
  const body = readFileSync(path, 'utf8').trim();
  const labels = labelList.split(',').map((name) => name.trim());
  const missing = missingParts({ body, labels });
  if (missing.length > 0) {
    console.error(`Not filed. Missing: ${missing.join(', ')}.`);
    process.exit(1);
  }
  const issue = gh<{ html_url: string }>([`${REPO}/issues`], {
    body: body.endsWith(FOOTER.trim()) ? body : body + FOOTER,
    labels,
    title,
  });
  console.info(issue.html_url);
}

if (import.meta.main) {
  const [command, ...rest] = process.argv.slice(2);
  if (command === 'check') check(rest);
  else if (command === 'new') create(rest);
  else {
    console.error('usage: bun issues:check [number…] | bun issues:new …');
    process.exit(1);
  }
}
