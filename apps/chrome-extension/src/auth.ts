// Signing the extension in to the web app with OAuth (PKCE, a public
// client): the same flow Claude and other apps use against /api/mcp
// (packages/api src/http/oauth.ts). The browser parts come in as `Deps`, so
// the flow is tested without Chrome (auth.test.ts).

export type Tokens = {
  access: string;
  clientId: string;
  /** Epoch milliseconds when the access token stops working. */
  expiresAt: number;
  refresh: string;
};

export type Store = {
  get<T>(key: string): Promise<T | undefined>;
  remove(key: string): Promise<void>;
  set(key: string, value: unknown): Promise<void>;
};

export type Fetch = (
  input: RequestInfo | URL,
  init?: RequestInit,
) => Promise<Response>;

export type Deps = {
  appUrl: string;
  fetch: Fetch;
  /** Opens the consent page and resolves with the address it sends back to. */
  launch: (url: string) => Promise<string>;
  /** Where the consent page sends the browser back (chrome.identity). */
  redirectUrl: string;
  store: Store;
  now?: () => number;
};

export const appName = 'Seawatts for Chrome';
const TOKENS = 'tokens';
const CLIENT = 'client';
/** Renew a minute early, so a call never leaves with a token about to end. */
const EARLY = 60_000;

export class SignedOut extends Error {
  override name = 'SignedOut';
}

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');

export async function pkce() {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(verifier),
  );
  return { challenge: base64url(new Uint8Array(digest)), verifier };
}

const origin = (deps: Deps) => deps.appUrl.replace(/\/$/, '');

/** A client id from dynamic registration, kept while the address is the same. */
async function clientId(deps: Deps) {
  const kept = await deps.store.get<{ id: string; redirect: string }>(CLIENT);
  if (kept?.redirect === deps.redirectUrl) return kept.id;
  const response = await deps.fetch(`${origin(deps)}/api/oauth/register`, {
    body: JSON.stringify({
      client_name: appName,
      redirect_uris: [deps.redirectUrl],
    }),
    headers: { 'content-type': 'application/json' },
    method: 'POST',
  });
  if (!response.ok) throw new Error(`Registration failed (${response.status})`);
  const { client_id } = (await response.json()) as { client_id: string };
  await deps.store.set(CLIENT, { id: client_id, redirect: deps.redirectUrl });
  return client_id;
}

async function tokenRequest(
  deps: Deps,
  form: Record<string, string>,
  client: string,
): Promise<Tokens | null> {
  const response = await deps.fetch(`${origin(deps)}/api/oauth/token`, {
    body: new URLSearchParams(form),
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    method: 'POST',
  });
  if (!response.ok) return null;
  const body = (await response.json()) as {
    access_token: string;
    expires_in: number;
    refresh_token: string;
  };
  return {
    access: body.access_token,
    clientId: client,
    expiresAt: (deps.now?.() ?? Date.now()) + body.expires_in * 1000,
    refresh: body.refresh_token,
  };
}

/**
 * The consent page, then the code for tokens. Resolves false when the person
 * chose "Not now".
 */
export async function signIn(deps: Deps): Promise<boolean> {
  const client = await clientId(deps);
  const { challenge, verifier } = await pkce();
  const state = base64url(crypto.getRandomValues(new Uint8Array(16)));
  const ask = new URL(`${origin(deps)}/app/connect`);
  for (const [name, value] of Object.entries({
    client_id: client,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    redirect_uri: deps.redirectUrl,
    response_type: 'code',
    state,
  }))
    ask.searchParams.set(name, value);
  const back = new URL(await deps.launch(ask.href));
  if (back.searchParams.get('state') !== state)
    throw new Error('The sign-in answer was for another request.');
  const iss = back.searchParams.get('iss');
  if (iss && iss !== new URL(origin(deps)).origin)
    throw new Error('The sign-in answer came from another server.');
  if (back.searchParams.get('error') === 'access_denied') return false;
  const code = back.searchParams.get('code');
  if (!code) throw new Error('The sign-in answer had no code.');
  const tokens = await tokenRequest(
    deps,
    {
      client_id: client,
      code,
      code_verifier: verifier,
      grant_type: 'authorization_code',
      redirect_uri: deps.redirectUrl,
    },
    client,
  );
  if (!tokens) throw new Error('The sign-in code was refused.');
  await deps.store.set(TOKENS, tokens);
  return true;
}

export const signedIn = async (deps: Deps) =>
  Boolean(await deps.store.get<Tokens>(TOKENS));

/** A new pair; a refused refresh means the connection was turned off. */
async function renew(deps: Deps, held: Tokens): Promise<Tokens> {
  const tokens = await tokenRequest(
    deps,
    {
      client_id: held.clientId,
      grant_type: 'refresh_token',
      refresh_token: held.refresh,
    },
    held.clientId,
  );
  if (!tokens) {
    await deps.store.remove(TOKENS);
    throw new SignedOut('Sign in again.');
  }
  await deps.store.set(TOKENS, tokens);
  return tokens;
}

/**
 * `fetch` with the access token, renewed when it is about to end and once
 * more if the API refuses it. Hand it to the SDK (`createSdk({ fetch })`).
 */
export function authedFetch(deps: Deps): Fetch {
  const send = async (input: RequestInfo | URL, init?: RequestInit) => {
    let held = await deps.store.get<Tokens>(TOKENS);
    if (!held) throw new SignedOut('Sign in first.');
    if (held.expiresAt - EARLY <= (deps.now?.() ?? Date.now()))
      held = await renew(deps, held);
    const call = (token: string) => {
      const headers = new Headers(init?.headers);
      headers.set('authorization', `Bearer ${token}`);
      return deps.fetch(input, { ...init, headers });
    };
    const answer = await call(held.access);
    if (answer.status !== 401) return answer;
    return call((await renew(deps, held)).access);
  };
  return send;
}

/** Ends the connection on the server too, then forgets the tokens. */
export async function signOut(deps: Deps) {
  const held = await deps.store.get<Tokens>(TOKENS);
  await deps.store.remove(TOKENS);
  if (held)
    await deps
      .fetch(`${origin(deps)}/api/oauth/revoke`, {
        body: new URLSearchParams({ token: held.refresh }),
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        method: 'POST',
      })
      // Signed out here either way; a connection the server didn't hear
      // about still shows on the API keys page, where it can be turned off.
      .catch(() => undefined);
}
