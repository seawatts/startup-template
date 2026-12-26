# Signing in

People sign in with Google, and on seacloud with Apple too. `packages/auth/src/sign-in-source.ts` decides which from the environment the app starts in, so the same build runs in both places.

| Where the app runs | What is set | Buttons |
| --- | --- | --- |
| seacloud | `LOGIN_URL`, `LOGIN_CLIENT_ID`, `LOGIN_CLIENT_SECRET`, by the platform | Google and Apple |
| Anywhere else | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, from the app's own registration at Google | Google |

With neither, the app stops at start and names what is missing. With both, `LOGIN_URL` wins.

## On seacloud

One sign-in service holds the registrations at Google and Apple for every app, so a new app registers nothing. `shared-login.ts` is a Better Auth plugin that sends people there; `signIn.social({ provider: 'google' })` and `'apple'` work as they would with the app's own registration.

- Accounts are stored under the provider's own id for the person. An app that gets its own registration later keeps its users (Apple's ids only within the same Apple team).
- The OAuth proxy stays out: the service sends people straight back to `<BETTER_AUTH_URL>/api/auth/callback/<provider>`, the only addresses it accepts.
- Session cookies are named `__Host-app.*`, because apps share one domain and a browser lets no other app set a cookie with that name. Read the prefix from `cookiePrefix` in `session-options.ts`, never write it out.
- Limits on sign-ins count per visitor by Cloudflare's `cf-connecting-ip` header.
- `shared-login.ts` is a copy of the plugin in seacloud's repository. Change it there first.

## The buttons

`ProviderButtons` in the web app asks `auth.signInMethods` which buttons to show. A person who gives up at the provider comes back to the same screen with `error` in the address and reads that it didn't work.

## Tests

`packages/auth/tests/shared-login.test.ts` signs in through a stand-in for the service, with this package's own settings, against a migrated Postgres. A change to what the service answers needs a run against the real service too.
