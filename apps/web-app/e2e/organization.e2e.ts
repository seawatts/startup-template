import { expect, type Page } from '@playwright/test';
import { test } from './fixtures';

// An app with neither Stripe nor email set up: nothing about plans shows, an
// organization can be made, and a teammate joins with a copied link.

// Set E2E_CAPTURE_DIR to save the screen in both themes (pull requests).
async function look(page: Page, name: string, project: string) {
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  const dir = process.env.E2E_CAPTURE_DIR;
  if (!dir) return;
  for (const theme of ['light', 'dark']) {
    await page.evaluate((value) => {
      localStorage.setItem('theme', value);
      document.documentElement.classList.toggle('dark', value === 'dark');
      document.documentElement.style.colorScheme = value;
    }, theme);
    await page.waitForTimeout(600);
    await page.screenshot({
      fullPage: true,
      path: `${dir}/${name}-${project}-${theme}.png`,
    });
  }
}

async function invite(page: Page, email: string) {
  await page.goto('/app/settings/organization');
  const button = page.getByRole('button', { exact: true, name: 'Invite' });
  // The field is on the page before React is, and what is typed then is lost.
  await expect(async () => {
    await page.getByLabel('Email').fill(email);
    await expect(button).toBeEnabled({ timeout: 500 });
  }).toPass();
  await button.click();
}

test.beforeEach(() => {
  test.skip(
    !!process.env.STRIPE_SECRET_KEY || !!process.env.RESEND_API_KEY,
    'for an app without payments and email',
  );
});

test('A teammate joins with a copied link', async ({
  guest,
  page,
  person,
}, testInfo) => {
  const project = testInfo.project.name;
  await invite(page, guest.person.email);
  await expect(page.getByText('Copy its link below')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Copy link' })).toBeVisible();
  await expect(page.getByText('Paid Plan Required')).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Billing' })).toHaveCount(0);
  await expect(page.getByText('Upgrade For Unlimited')).toHaveCount(0);
  await look(page, 'organization', project);

  const read = await page.request.get(
    `/api/rpc/orgMembers/invitations?data=${encodeURIComponent('{"json":null}')}`,
  );
  const [invitation] = (await read.json()).json as { id: string }[];
  const link = `/app/invitation/${invitation?.id}`;

  // The inviter's own account is not the one it was made for.
  await page.goto(link);
  await expect(page.getByText("This invitation can't be used")).toBeVisible();
  await look(page, 'invitation-wrong-person', project);

  await guest.page.goto(link);
  await expect(
    guest.page.getByText('E2E Person invited you as a member.'),
  ).toBeVisible();
  await look(guest.page, 'invitation', project);
  await guest.page.getByRole('button', { exact: true, name: 'Join' }).click();
  await guest.page.waitForURL('**/app/dashboard');
  const current = await guest.page.request.get(
    `/api/rpc/org/current?data=${encodeURIComponent('{"json":null}')}`,
  );
  expect((await current.json()).json.id).toBe(person.organizationId);

  // Used once, it is gone.
  await page.goto('/app/settings/organization');
  await expect(page.getByText(guest.person.email)).toBeVisible();
  await expect(page.getByText('Pending Invitations')).toHaveCount(0);
});

test('An invitation can be taken back', async ({ guest, page }) => {
  await invite(page, guest.person.email);
  await page.getByRole('button', { name: 'Revoke' }).click();
  await expect(page.getByText('Pending Invitations')).toHaveCount(0);
});

test('Billing says there are no paid plans', async ({ page }, testInfo) => {
  await page.goto('/app/settings/billing');
  await expect(page.getByText('This app has no paid plans.')).toBeVisible();
  await look(page, 'billing', testInfo.project.name);
});

test('Sign-in offers only what works', async ({ browser }, testInfo) => {
  const context = await browser.newContext({
    baseURL: testInfo.project.use.baseURL,
    viewport: testInfo.project.use.viewport,
  });
  const page = await context.newPage();
  await page.goto('/app/invitation/inv_none');
  await expect(page).toHaveURL(/sign-in\?callbackUrl=%2Fapp%2Finvitation/);
  await expect(
    page.getByRole('button', { name: 'Continue with Google' }),
  ).toBeVisible();
  await expect(page.getByLabel('Password')).toHaveCount(0);
  await look(page, 'sign-in', testInfo.project.name);
  await context.close();
});
