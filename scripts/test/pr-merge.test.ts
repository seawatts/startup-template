// Which issues a pull request's description finishes, moves on or leaves out
// (scripts/pr-merge.ts).
import { expect, test } from 'bun:test';
import { readLinks } from '../pr-merge';

test('reads finished and partly done issues', () => {
  const links = readLinks(
    [
      '_Requested by **Chris**_',
      '',
      'Closes #12',
      '- Fixes #13',
      'Refs #14: the Watch widget is left',
      'Refs #15 (steps 3 and 4)',
    ].join('\n'),
  );
  expect(links).toEqual({
    closes: [12, 13],
    none: null,
    problems: [],
    refs: [
      { issue: 14, left: 'the Watch widget is left' },
      { issue: 15, left: 'steps 3 and 4' },
    ],
  });
});

test('refuses a description that names no issue', () => {
  expect(readLinks('Follow-up to #25.').problems).toHaveLength(1);
  expect(readLinks('').problems).toHaveLength(1);
  // What a template or an example says is not a link.
  expect(
    readLinks('<!-- Closes #1 -->\n`Closes #2`\n```\nCloses #3\n```').problems,
  ).toHaveLength(1);
});

test('takes a stated reason for no issue', () => {
  const links = readLinks('No issue: weekly changelog post');
  expect(links.none).toBe('weekly changelog post');
  expect(links.problems).toEqual([]);
  expect(readLinks('No issue:').problems).toHaveLength(1);
});

test('refuses a partial link that hides what is left', () => {
  expect(readLinks('Refs #14').problems[0]).toContain('what is left');
});

test('refuses two issues on one closing line, which GitHub half reads', () => {
  expect(readLinks('Closes #1, #2').problems[0]).toContain('only the first');
  expect(readLinks('Closes #1\nCloses #2').problems).toEqual([]);
});

test('an issue both finished and mentioned counts as finished', () => {
  const links = readLinks('Closes #9\nRefs #9: nothing');
  expect(links.closes).toEqual([9]);
  expect(links.refs).toEqual([]);
});
