import { betterAuth } from 'better-auth';
import { lastLoginMethod, organization } from 'better-auth/plugins';
import { sessionOptions } from './session-options';
import { sharedLogin } from './shared-login';
import { signInSource } from './sign-in-source';

export const auth = betterAuth({
  // Cookie, database, secret and session settings, shared with the
  // session-only reader (session-reader.ts).
  ...sessionOptions,

  emailAndPassword: {
    enabled: false, // Only Google, and Apple on seacloud
  },
  // Debug: log API errors
  onAPIError: {
    onError(error) {
      console.error('[BETTER AUTH ERROR]', error);
    },
  },
  // experimental: {
  //   joins: true,
  // },

  plugins: [
    lastLoginMethod({
      storeInDatabase: true,
    }),
    organization({
      allowUserToCreateOrganization: true,
      invitationExpiresIn: 60 * 60 * 24 * 7, // 7 days
      membershipLimit: 50,
      organizationLimit: 10,
      // `orgMembers.invite` (packages/api) sends the email, if the app sends any.
    }),
    ...(signInSource.shared ? [sharedLogin(signInSource.login)] : []),
  ],

  socialProviders: signInSource.shared ? {} : { google: signInSource.google },

  // Trusted origins for CORS and the native app's deep links (scheme
  // prefixes, matched with startsWith).
  trustedOrigins: [
    // Production app scheme
    'startuptemplate://',

    // Development app scheme (different bundle ID)
    'startuptemplate-development://',

    // Preview app scheme (different bundle ID)
    'startuptemplate-preview://',

    // Local development servers
    ...(process.env.NODE_ENV === 'development'
      ? ['http://192.168.', 'http://localhost:3000']
      : []),
  ],
});

export type Auth = typeof auth;
export type Session = typeof auth.$Infer.Session;
export type User = typeof auth.$Infer.Session.user;
