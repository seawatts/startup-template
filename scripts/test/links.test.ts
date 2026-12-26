import { expect, test } from 'bun:test';

const root = new URL('../../', import.meta.url).pathname;
const app = `${root}apps/web-app/src/app/`;

/** Every address the web app answers, as a pattern. */
const pages = [...new Bun.Glob('**/{page.tsx,route.ts}').scanSync(app)].map(
  (file) => {
    const path = file
      .split('/')
      .slice(0, -1)
      .filter((part) => !/^\(.*\)$/.test(part))
      .map((part) => {
        if (part.startsWith('[[...')) return '.*';
        if (part.startsWith('[...')) return '.+';
        if (part.startsWith('[')) return '[^/]+';
        return part.replaceAll('.', '\\.');
      })
      .join('/');
    return new RegExp(`^/${path.replace(/\/\.\*$/, '(/.*)?')}/?$`);
  },
);

// What takes a person to an address: a link, a redirect or the router.
const link =
  /(?:\bhref(?:=|:\s*)\{?|\b(?:push|replace|redirect)\(|location\.href = )\s*(["'`])(\/(?!\/)[^"'`\n]*)\1/g;

/** The address without its query, with a word for each value put in. */
const address = (text: string) =>
  text.replace(/\$\{[^}]*\}/g, 'x').replace(/[?#].*$/, '');

test('every link in the web app leads to a page', async () => {
  const dead: string[] = [];
  let seen = 0;
  for (const file of new Bun.Glob('**/*.{ts,tsx}').scanSync(app)) {
    const text = await Bun.file(app + file).text();
    for (const [, , to] of text.matchAll(link)) {
      seen++;
      if (!pages.some((page) => page.test(address(to ?? ''))))
        dead.push(`${file}: ${to}`);
    }
  }
  expect(seen).toBeGreaterThan(20);
  expect(dead).toEqual([]);
});

test('every entry of the sidebar leads to a page', async () => {
  const text = await Bun.file(
    `${app}(app)/app/_components/app-sidebar/app-sidebar.tsx`,
  ).text();
  const entries = [...text.matchAll(/url: '(\/[^']*)'/g)].map(([, to]) => to);
  expect(entries.length).toBeGreaterThan(3);
  for (const to of entries)
    expect(
      pages.some((page) => page.test(to ?? '')),
      to,
    ).toBe(true);
});
