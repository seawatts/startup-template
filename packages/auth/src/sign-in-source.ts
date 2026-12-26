import { env } from './env';
import type { LoginEnv } from './shared-login';

export type SignInMethod = 'apple' | 'google';

type Given = Partial<LoginEnv> & {
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
};

/**
 * Who signs people in. On seacloud, its shared service does, with Google and
 * Apple; the platform puts LOGIN_* in every app's environment. Anywhere else,
 * the app's own registration at Google (docs/agents/sign-in.md).
 */
export function signInSourceFrom(given: Given) {
  const { LOGIN_CLIENT_ID, LOGIN_CLIENT_SECRET, LOGIN_URL } = given;
  if (LOGIN_URL) {
    if (!LOGIN_CLIENT_ID || !LOGIN_CLIENT_SECRET) {
      throw new Error(
        'LOGIN_URL is set without LOGIN_CLIENT_ID and LOGIN_CLIENT_SECRET',
      );
    }
    return {
      login: { LOGIN_CLIENT_ID, LOGIN_CLIENT_SECRET, LOGIN_URL },
      shared: true as const,
    };
  }
  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } = given;
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) {
    throw new Error(
      'Nobody can sign in: set LOGIN_URL, LOGIN_CLIENT_ID and LOGIN_CLIENT_SECRET, or GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET',
    );
  }
  return {
    google: { clientId: GOOGLE_CLIENT_ID, clientSecret: GOOGLE_CLIENT_SECRET },
    shared: false as const,
  };
}

export const signInSource = signInSourceFrom(env);

/** The buttons the sign-in screens show. */
export const signInMethods: SignInMethod[] = signInSource.shared
  ? ['google', 'apple']
  : ['google'];
