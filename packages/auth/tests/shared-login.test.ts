import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';

// Whole sign-ins through a stand-in for seacloud's sign-in service, which
// answers as the real one does (docs/agents/sign-in.md). Needs a migrated
// PostgreSQL, like session-reader.test.ts.
const url = process.env.TEST_POSTGRES_URL;

const client = {
  LOGIN_CLIENT_ID: 'the-app',
  LOGIN_CLIENT_SECRET: 'the secret of the app',
};
const run = crypto.randomUUID();

/** Who is at the browser, as each provider knows them. */
const people = {
  apple: { email: `apple-${run}@example.com`, id: `a.${run}`, name: '' },
  google: { email: `google-${run}@example.com`, id: `g.${run}`, name: 'Ada' },
};

const signing = await generateKeyPair('RS256');
const asked = new Map<string, URLSearchParams>();
/** Set to make the service answer for the other provider. */
let answersFor: 'apple' | 'google' | undefined;

const service = Bun.serve({
  async fetch(request) {
    const { origin, pathname, searchParams } = new URL(request.url);
    if (pathname === '/.well-known/openid-configuration') {
      return Response.json({
        authorization_endpoint: `${origin}/authorize`,
        id_token_signing_alg_values_supported: ['RS256'],
        issuer: origin,
        jwks_uri: `${origin}/jwks`,
        token_endpoint: `${origin}/token`,
        userinfo_endpoint: `${origin}/userinfo`,
      });
    }
    if (pathname === '/jwks') {
      const key = await exportJWK(signing.publicKey);
      return Response.json({ keys: [{ ...key, alg: 'RS256', kid: 'one' }] });
    }
    if (pathname === '/authorize') {
      const code = crypto.randomUUID();
      asked.set(code, searchParams);
      const back = new URL(searchParams.get('redirect_uri') ?? '');
      back.searchParams.set('code', code);
      back.searchParams.set('state', searchParams.get('state') ?? '');
      return Response.redirect(back.href);
    }
    const given = new URLSearchParams(await request.text());
    const request_ = asked.get(given.get('code') ?? '');
    if (
      pathname !== '/token' ||
      !request_ ||
      given.get('client_id') !== client.LOGIN_CLIENT_ID ||
      given.get('client_secret') !== client.LOGIN_CLIENT_SECRET
    ) {
      return Response.json({ error: 'invalid_grant' }, { status: 400 });
    }
    const provider = answersFor ?? (request_.get('idp') as 'apple' | 'google');
    const person = people[provider];
    const token = await new SignJWT({
      email: `${provider}@id.invalid`,
      email_verified: true,
      nonce: request_.get('nonce') ?? undefined,
      'urn:seacloud:identity': { ...person, emailVerified: true, provider },
    })
      .setProtectedHeader({ alg: 'RS256', kid: 'one' })
      .setIssuer(origin)
      .setAudience(client.LOGIN_CLIENT_ID)
      .setSubject(`the service's own id for ${provider}`)
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(signing.privateKey);
    return Response.json({
      access_token: 'unused',
      id_token: token,
      token_type: 'Bearer',
    });
  },
  port: 0,
});

describe.skipIf(!url)('sign-in through seacloud', () => {
  let app: ReturnType<typeof start>;
  let address: string;
  const made = new Set<string>();

  const start = () =>
    Bun.spawn(['bun', `${import.meta.dir}/fixtures/auth-app.ts`], {
      env: {
        ...process.env,
        ...client,
        BETTER_AUTH_SECRET: 'test-only-secret-test-only-secret-0000',
        GOOGLE_CLIENT_ID: '',
        GOOGLE_CLIENT_SECRET: '',
        LOGIN_URL: service.url.origin,
        POSTGRES_URL: url,
      },
      stderr: 'inherit',
      stdout: 'pipe',
    });

  beforeAll(async () => {
    app = start();
    const { value } = await app.stdout.getReader().read();
    address = new TextDecoder().decode(value).trim();
  });

  afterAll(async () => {
    for (const id of made) {
      await fetch(`${address}/${id}`, { method: 'DELETE' });
    }
    app.kill();
    service.stop(true);
  });

  /** Presses the button and follows it to the end, with a new browser. */
  async function signIn(provider: 'apple' | 'google') {
    const cookies = new Map<string, string>();
    const lines: string[] = [];
    const go = async (to: string, init: RequestInit = {}) => {
      const headers = new Headers(init.headers);
      headers.set('origin', address);
      if (to.startsWith(address)) {
        const pairs = [...cookies].map(([name, value]) => `${name}=${value}`);
        headers.set('cookie', pairs.join('; '));
      }
      const answer = await fetch(to, { ...init, headers, redirect: 'manual' });
      for (const line of answer.headers.getSetCookie()) {
        lines.push(line);
        const [, name = '', value = ''] = /^([^=]+)=([^;]*)/.exec(line) ?? [];
        cookies.set(name, value);
      }
      return answer;
    };
    const pressed = await go(`${address}/api/auth/sign-in/social`, {
      body: JSON.stringify({
        callbackURL: '/app',
        errorCallbackURL: '/sign-in?callbackUrl=%2Fapp',
        provider,
      }),
      headers: { 'content-type': 'application/json' },
      method: 'POST',
    });
    const sentTo = new URL(((await pressed.json()) as { url: string }).url);
    const back = (await go(sentTo.href)).headers.get('location') ?? '';
    const landed = await go(back);
    const ended = landed.headers.get('location');
    const read = async (path: string) =>
      (await go(`${address}/api/auth/${path}`)).json();
    const session = await read('get-session');
    if (session) made.add(session.user.id);
    return { ended, lines, read, sentTo, session };
  }

  it('signs in with each provider under its own id for the person', async () => {
    for (const provider of ['google', 'apple'] as const) {
      const { ended, read, sentTo, session } = await signIn(provider);
      expect(sentTo.origin).toBe(service.url.origin);
      expect(sentTo.searchParams.get('redirect_uri')).toBe(
        `${address}/api/auth/callback/${provider}`,
      );
      expect(ended).toBe('/app');
      const person = people[provider];
      expect(session.user).toMatchObject({
        email: person.email,
        emailVerified: true,
        lastLoginMethod: provider,
        name: person.name || person.email,
      });
      expect(await read('list-accounts')).toMatchObject([
        { accountId: person.id, providerId: provider },
      ]);
    }
  });

  it('comes back to the same person the next time', async () => {
    const [one, two] = [await signIn('google'), await signIn('google')];
    expect(one.session.user.id).toBeString();
    expect(two.session.user.id).toBe(one.session.user.id);
  });

  it('keeps the session in a cookie that no neighbour can set', async () => {
    const { lines } = await signIn('google');
    const session = lines.find((line) => line.includes('session_token='));
    expect(session).toStartWith('__Host-app.session_token=');
    expect(session).toContain('Secure');
    expect(session).toContain('Path=/;');
    expect(session).not.toContain('Domain');
  });

  it('refuses an answer for the other provider', async () => {
    answersFor = 'apple';
    const { ended, session } = await signIn('google').finally(() => {
      answersFor = undefined;
    });
    expect(ended).toBeNull();
    expect(session).toBeNull();
  });
});
