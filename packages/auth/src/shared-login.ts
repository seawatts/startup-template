import { genericOAuth } from 'better-auth/plugins/generic-oauth';

// Google and Apple through seacloud's sign-in service. The same plugin as
// seacloud's packages/sign-in: a change to what the service answers is made
// there first, then here.

type Provider = 'apple' | 'google';

/** Who the provider says this is, as the service tells an app. */
type Identity = {
  email: string;
  emailVerified: boolean;
  /** The provider's own id for the person. */
  id: string;
  name: string;
  provider: Provider;
};

const identityClaim = 'urn:seacloud:identity';

/** What the platform puts in an app's environment. */
export type LoginEnv = {
  LOGIN_CLIENT_ID: string;
  LOGIN_CLIENT_SECRET: string;
  LOGIN_URL: string;
};

function shared(env: LoginEnv, provider: Provider) {
  const identity = (profile: Record<string, unknown>) => {
    const found = profile[identityClaim] as Identity | undefined;
    if (found?.provider !== provider) {
      throw new Error(`the sign-in service did not answer for ${provider}`);
    }
    return found;
  };
  return {
    // The account is stored under the provider's own id for the person, so an
    // app that gets its own registration later keeps its users.
    accountSubject: ({ profile }: { profile: Record<string, unknown> }) =>
      identity(profile).id,
    authorizationUrlParams: { idp: provider },
    clientId: env.LOGIN_CLIENT_ID,
    clientSecret: env.LOGIN_CLIENT_SECRET,
    discoveryUrl: `${env.LOGIN_URL}/.well-known/openid-configuration`,
    mapProfileToUser: (profile: Record<string, unknown>) => {
      const { email, emailVerified, name } = identity(profile);
      return { email, emailVerified, name: name || email };
    },
    pkce: true,
    prompt: 'login' as const,
    providerId: provider,
    requireIdTokenVerification: true,
    scopes: ['openid', 'profile', 'email'],
  };
}

/** `signIn.social({ provider: 'google' })` and `'apple'` work as usual. */
export function sharedLogin(env: LoginEnv) {
  return genericOAuth({
    config: [shared(env, 'google'), shared(env, 'apple')],
  });
}
