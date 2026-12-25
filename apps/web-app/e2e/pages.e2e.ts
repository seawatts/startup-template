import { expect, type Page } from '@playwright/test';
import { publicPages } from '../src/lib/marketing/public-pages';
import { test } from './fixtures';

// Every page at both sizes: it answers, shows its content, starts in the
// browser without an error and never scrolls sideways. A page's own
// behavior is tested in its own file.

const signedInPages = [
  '/app/dashboard',
  '/app/links',
  '/app/api-keys',
  '/app/auth-code',
  '/app/onboarding/local-setup?orgName=acme&webhookName=orders',
  '/app/onboarding/success?orgName=acme&webhookName=orders',
  '/app/settings/organization',
  '/app/settings/billing',
];

// Set E2E_CAPTURE_DIR to save each page in both themes (pull requests).
async function capture(page: Page, path: string, project: string) {
  const dir = process.env.E2E_CAPTURE_DIR;
  if (!dir) return;
  const name = path.replace(/\?.*/, '').replace(/\W+/g, '-').slice(1) || 'home';
  for (const theme of ['light', 'dark']) {
    await page.evaluate((value) => {
      localStorage.setItem('theme', value);
      document.documentElement.classList.toggle('dark', value === 'dark');
      document.documentElement.style.colorScheme = value;
    }, theme);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${dir}/${name}-${project}-${theme}.png` });
  }
}

async function opens(page: Page, path: string, project: string) {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' && /hydrat/i.test(message.text()))
      errors.push(message.text());
  });
  const answer = await page.goto(path);
  expect(answer?.status()).toBe(200);
  // Not sent somewhere else, such as to sign in.
  expect(new URL(page.url()).pathname).toBe(path.replace(/\?.*/, ''));
  await expect(page).toHaveTitle(/\S/);
  await expect(page.getByText('Something went wrong')).toHaveCount(0);
  await page.waitForLoadState('load');
  await page.waitForTimeout(500);
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
  await capture(page, path, project);
}

test.describe('signed out', () => {
  // The browser's own context, without the signed-in person.
  test.use({ context: ({ browser }, use) => browser.newContext().then(use) });
  for (const path of [
    ...publicPages,
    '/blog/introducing-acme-ai',
    '/sign-in',
    '/sign-up',
  ])
    test(`${path} opens`, async ({ page }, testInfo) => {
      await opens(page, path, testInfo.project.name);
    });

  test('a page has its own title and share preview', async ({ request }) => {
    const html = await (await request.get('/blog/introducing-acme-ai')).text();
    expect(html).toContain('<title>Introducing Seawatts.ai</title>');
    const image = /content="([^"]+)" property="og:image"/.exec(html)?.[1];
    expect(image).toBeTruthy();
    const picture = await request.get(new URL(image as string).pathname);
    expect(picture.headers()['content-type']).toBe('image/jpeg');
  });

  test('an address that names nothing answers 404', async ({ page }) => {
    for (const path of ['/nothing-here', '/docs/nothing', '/blog/nothing']) {
      const answer = await page.goto(path);
      expect(answer?.status()).toBe(404);
      await expect(page.getByText('Page not found')).toBeVisible();
    }
  });

  test('sign-in never sends anyone to another site', async ({ page }) => {
    await page.goto('/sign-in?callbackUrl=https%3A%2F%2Fevil.example%2F');
    await expect(page.getByRole('link', { name: 'Sign up' })).toHaveAttribute(
      'href',
      '/sign-up',
    );
  });
});

test.describe('signed in', () => {
  for (const path of signedInPages)
    test(`${path} opens`, async ({ page }, testInfo) => {
      await opens(page, path, testInfo.project.name);
    });

  test('moving between pages keeps the app open', async ({ page }) => {
    await page.goto('/app/settings/organization');
    await page.evaluate(() => {
      document.body.dataset.kept = 'yes';
    });
    await page.getByRole('tab', { name: 'Billing' }).click();
    await expect(page).toHaveURL(/\/app\/settings\/billing$/);
    expect(await page.evaluate(() => document.body.dataset.kept)).toBe('yes');
  });
});
