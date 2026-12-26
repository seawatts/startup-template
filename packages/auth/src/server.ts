import { betterAuth } from 'better-auth';
import { lastLoginMethod, oAuthProxy, organization } from 'better-auth/plugins';
import { env } from './env';
import { sessionOptions } from './session-options';
import { sharedLogin } from './shared-login';
import { signInSource } from './sign-in-source';

// Fallback production URL for OAuth proxy (used when Vercel env vars not available)
const FALLBACK_PRODUCTION_URL = 'https://startup-template-mu.vercel.app';

// Production URL for OAuth proxy - always use the production deployment
// This allows OAuth to work from mobile devices even during local development
const productionUrl = env.VERCEL_PROJECT_PRODUCTION_URL
  ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`
  : FALLBACK_PRODUCTION_URL;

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
    // The shared service sends people straight back to each app's own address,
    // so the proxy, which goes through the production one, stays out.
    signInSource.shared
      ? sharedLogin(signInSource.login)
      : oAuthProxy({ productionURL: productionUrl }),
    lastLoginMethod({
      storeInDatabase: true,
    }),
    organization({
      allowUserToCreateOrganization: true,
      invitationExpiresIn: 60 * 60 * 24 * 7, // 7 days
      membershipLimit: 50,
      organizationLimit: 10,
      sendInvitationEmail: async ({ email, organization, inviter }) => {
        // TODO: Implement email sending using @seawatts/email package
        console.log(
          'Sending invitation email to',
          email,
          'for organization',
          organization.name,
          'from',
          inviter.user.name,
        );
      },
    }),
  ],

  // The redirect address is left to the OAuth proxy; set `redirectURI` here
  // only if Google Cloud Console needs it.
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
