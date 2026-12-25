import { describe, expect, test } from 'bun:test';
import {
  authedFetch,
  type Deps,
  pkce,
  SignedOut,
  signIn,
  signOut,
  type Tokens,
} from './auth';

const appUrl = 'https://app.example';
const redirectUrl = 'https://abc.chromiumapp.org/';

/** A pretend web app: registration, the token endpoint and one API call. */
function server(options: { refuseRefresh?: boolean } = {}) {
  const calls: { body: string; path: string; token?: string }[] = [];
  let issued = 0;
  const pair = () => {
    issued += 1;
    return {
      access_token: `sto_${issued}`,
      expires_in: 3600,
      refresh_token: `str_${issued}`,
      token_type: 'Bearer',
    };
  };
  const fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const body = init?.body ? String(init.body) : '';
    const token = new Headers(init?.headers)
      .get('authorization')
      ?.replace('Bearer ', '');
    calls.push({ body, path: url.pathname, token });
    if (url.pathname === '/api/oauth/register')
      return Response.json({ client_id: 'stc_1' }, { status: 201 });
    if (url.pathname === '/api/oauth/token') {
      const form = new URLSearchParams(body);
      if (form.get('grant_type') === 'refresh_token' && options.refuseRefresh)
        return Response.json({ error: 'invalid_grant' }, { status: 400 });
      return Response.json(pair());
    }
    if (url.pathname === '/api/oauth/revoke')
      return new Response(null, { status: 200 });
    // The API: only the newest access token works.
    return token === `sto_${issued}`
      ? Response.json({ ok: true })
      : Response.json({ code: 'UNAUTHORIZED' }, { status: 401 });
  };
  return { calls, fetch };
}

function memory() {
  const kept = new Map<string, unknown>();
  return {
    get: async <T>(key: string) => kept.get(key) as T | undefined,
    kept,
    remove: async (key: string) => void kept.delete(key),
    set: async (key: string, value: unknown) => void kept.set(key, value),
  };
}

function deps(
  launch: Deps['launch'],
  options: { refuseRefresh?: boolean } = {},
) {
  const api = server(options);
  const store = memory();
  let now = 1_000_000;
  return {
    api,
    clock: (ms: number) => {
      now += ms;
    },
    deps: {
      appUrl,
      fetch: api.fetch,
      launch,
      now: () => now,
      redirectUrl,
      store,
    } satisfies Deps,
    store,
  };
}

/** The consent page saying yes: back to the extension with a code. */
const allow = async (url: string) => {
  const ask = new URL(url);
  expect(ask.origin + ask.pathname).toBe(`${appUrl}/app/connect`);
  expect(ask.searchParams.get('code_challenge_method')).toBe('S256');
  expect(ask.searchParams.get('redirect_uri')).toBe(redirectUrl);
  const back = new URL(redirectUrl);
  back.searchParams.set('code', 'code_1');
  back.searchParams.set('state', ask.searchParams.get('state') ?? '');
  back.searchParams.set('iss', appUrl);
  return back.href;
};

describe('extension sign-in', () => {
  test('pkce makes an S256 challenge of the verifier', async () => {
    const { challenge, verifier } = await pkce();
    const digest = new Uint8Array(
      await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)),
    );
    expect(challenge).toBe(Buffer.from(digest).toString('base64url'));
    expect(verifier).toMatch(/^[\w-]{43}$/);
  });

  test('registers once, signs in and keeps the tokens', async () => {
    const t = deps(allow);
    expect(await signIn(t.deps)).toBe(true);
    expect(await signIn(t.deps)).toBe(true);
    const registered = t.api.calls.filter(
      (call) => call.path === '/api/oauth/register',
    );
    expect(registered).toHaveLength(1);
    const exchange = new URLSearchParams(
      t.api.calls.find((call) => call.path === '/api/oauth/token')?.body,
    );
    expect(exchange.get('grant_type')).toBe('authorization_code');
    expect(exchange.get('code_verifier')).toMatch(/^[\w-]{43}$/);
    expect((t.store.kept.get('tokens') as Tokens).access).toBe('sto_2');
  });

  test('"Not now" leaves the extension signed out', async () => {
    const t = deps(async (url) => {
      const back = new URL(redirectUrl);
      back.searchParams.set('error', 'access_denied');
      back.searchParams.set(
        'state',
        new URL(url).searchParams.get('state') ?? '',
      );
      return back.href;
    });
    expect(await signIn(t.deps)).toBe(false);
    expect(t.store.kept.has('tokens')).toBe(false);
  });

  test('refuses an answer for another request', async () => {
    const t = deps(async () => `${redirectUrl}?code=x&state=other`);
    await expect(signIn(t.deps)).rejects.toThrow('another request');
  });

  test('renews a token about to end before the call', async () => {
    const t = deps(allow);
    await signIn(t.deps);
    t.clock(3600_000 - 30_000);
    const answer = await authedFetch(t.deps)(`${appUrl}/api/v1/links.list`);
    expect(answer.status).toBe(200);
    expect(t.api.calls.at(-1)?.token).toBe('sto_2');
  });

  test('renews once when the API refuses the token', async () => {
    const t = deps(allow);
    await signIn(t.deps);
    t.store.kept.set('tokens', {
      ...(t.store.kept.get('tokens') as Tokens),
      access: 'sto_old',
    });
    const answer = await authedFetch(t.deps)(`${appUrl}/api/v1/links.list`);
    expect(answer.status).toBe(200);
  });

  test('a refused refresh signs the extension out', async () => {
    const t = deps(allow, { refuseRefresh: true });
    await signIn(t.deps);
    t.clock(3600_000);
    await expect(
      authedFetch(t.deps)(`${appUrl}/api/v1/links.list`),
    ).rejects.toBeInstanceOf(SignedOut);
    expect(t.store.kept.has('tokens')).toBe(false);
  });

  test('sign out ends the connection on the server', async () => {
    const t = deps(allow);
    await signIn(t.deps);
    await signOut(t.deps);
    const revoke = t.api.calls.find(
      (call) => call.path === '/api/oauth/revoke',
    );
    expect(new URLSearchParams(revoke?.body).get('token')).toBe('str_1');
    expect(t.store.kept.has('tokens')).toBe(false);
  });
});
