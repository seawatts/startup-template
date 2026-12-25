// What an issue needs before another session can pick it up
// (scripts/issues.ts, docs/agents/issues.md).
import { expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { missingParts, SECTIONS } from '../issues';

const ROOT = join(import.meta.dir, '../..');
const labels = ['bug', 'priority:p2', 'area:ios'];
const body = [
  '**Status:** Ready',
  '**Runs in:** cloud and Mac',
  ...SECTIONS.flatMap((section) => ['', `## ${section}`, '', 'Words.']),
].join('\n');

test('a full issue is ready', () => {
  expect(missingParts({ body, labels })).toEqual([]);
  expect(missingParts({ body: body.replaceAll('\n', '\r\n'), labels })).toEqual(
    [],
  );
});

test('names each missing or empty part', () => {
  expect(missingParts({ body: null, labels: [] })).toEqual([
    'Status line',
    'Runs in line',
    ...SECTIONS,
    'one priority: label',
    'an area: label',
  ]);
  expect(
    missingParts({
      body: body.replace('## Plan\n\nWords.', '## Plan\n'),
      labels,
    }),
  ).toEqual(['Plan (empty)']);
});

test('a status that waits says on what', () => {
  const waiting = (status: string) =>
    missingParts({ body: body.replace('Ready', status), labels });
  expect(waiting('Needs Chris: pick A or B')).toEqual([]);
  expect(waiting('Blocked: #12')).toEqual([]);
  expect(waiting('Needs Chris')).toEqual(['Status line']);
});

test("GitHub's own form starts from the same sections", () => {
  const template = readFileSync(
    join(ROOT, '.github/ISSUE_TEMPLATE/work.md'),
    'utf8',
  );
  expect([...template.matchAll(/^## (.+)$/gm)].map(([, name]) => name)).toEqual(
    [...SECTIONS],
  );
});

const NIGHTLY = join(ROOT, '.github/workflows/ios-nightly.yml');

test.skipIf(!existsSync(NIGHTLY))(
  "the nightly iPhone run's issue has every part",
  () => {
    const workflow = readFileSync(NIGHTLY, 'utf8');
    const lines = /const parts = \[([\s\S]*?)\n\s*\]\.join/.exec(workflow)?.[1];
    const written = [...(lines ?? '').matchAll(/^\s*(['`])(.*)\1,$/gm)]
      .map(([, , line]) => line)
      .join('\n');
    expect(
      missingParts({
        body: written,
        labels:
          /labels: \[(.*)\]/
            .exec(workflow)?.[1]
            ?.split(',')
            .map((name) => name.trim().replaceAll("'", '')) ?? [],
      }),
    ).toEqual([]);
  },
);
