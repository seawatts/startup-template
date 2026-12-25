import { createHash, randomBytes } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { test } from './fixtures';

// The consent page an AI app (Claude and others) sends a person to when it
// connects to the MCP server over OAuth: the app's request read back, Allow
// sends the browser back with a code, the code swaps for tokens that call
// MCP, and a broken request says to start again in the app.

const callback = 'http://127.0.0.1:33418/callback';

async function capture(page: Page, name: string, project: string) {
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

test('Connect an AI app: allow, swap the code, call MCP', async ({
  page,
  request,
}, testInfo) => {
  const registered = await request.post('/api/oauth/register', {
    data: { client_name: 'E2E Assistant', redirect_uris: [callback] },
  });
  expect(registered.status()).toBe(201);
  const { client_id } = (await registered.json()) as { client_id: string };
  const verifier = randomBytes(32).toString('base64url');
  const query = new URLSearchParams({
    client_id,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
    redirect_uri: callback,
    response_type: 'code',
    state: 'e2e',
  });

  let back: URL | null = null;
  await page.route(`${callback}**`, async (route) => {
    back = new URL(route.request().url());
    await route.fulfill({ body: 'back in the app', contentType: 'text/plain' });
  });
  await page.goto(`/app/connect?${query}`);
  await expect(
    page.getByRole('heading', { name: 'Connect E2E Assistant' }),
  ).toBeVisible();
  await expect(page.getByText('127.0.0.1:33418')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Not now' })).toHaveAttribute(
    'href',
    /error=access_denied/,
  );
  await capture(page, 'connect', testInfo.project.name);

  await page.getByRole('button', { name: 'Allow' }).click();
  await expect.poll(() => back?.searchParams.get('state')).toBe('e2e');
  const code = (back as URL | null)?.searchParams.get('code') ?? '';
  const tokens = await request.post('/api/oauth/token', {
    form: {
      client_id,
      code,
      code_verifier: verifier,
      grant_type: 'authorization_code',
      redirect_uri: callback,
    },
  });
  expect(tokens.status()).toBe(200);
  const { access_token } = (await tokens.json()) as { access_token: string };
  const listed = await request.post('/api/mcp', {
    data: { id: 1, jsonrpc: '2.0', method: 'tools/list' },
    headers: {
      accept: 'application/json, text/event-stream',
      authorization: `Bearer ${access_token}`,
    },
  });
  expect(listed.status()).toBe(200);
});

test('Connect an AI app: a broken request says to start again', async ({
  page,
}, testInfo) => {
  await page.goto(
    `/app/connect?client_id=nope&redirect_uri=${encodeURIComponent(callback)}&response_type=code`,
  );
  await expect(
    page.getByRole('heading', { name: "This request can't be used" }),
  ).toBeVisible();
  await expect(page.getByText('Start again in the app.')).toBeVisible();
  await capture(page, 'connect-broken', testInfo.project.name);
});
