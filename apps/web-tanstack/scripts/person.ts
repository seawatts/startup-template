// A signed-in person with five short links, made the way the browser tests
// make one (apps/web-app/e2e/fixtures.ts), for timing the Links page. Prints
// the session cookie's value. Needs POSTGRES_URL, POSTGRES_AUTH_URL and
// BETTER_AUTH_SECRET for the local database (`bun db:local`).
import { createHmac, randomBytes } from 'node:crypto';
import postgres from 'postgres';

const required = (name: string) => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} must be set`);
  return value;
};

const web = postgres(required('POSTGRES_URL'), { max: 1, prepare: false });
const auth = postgres(required('POSTGRES_AUTH_URL'), {
  max: 1,
  prepare: false,
});
const id = randomBytes(8).toString('hex');
const token = randomBytes(24).toString('hex');
const userId = `user_cmp_${id}`;
const orgId = `org_cmp_${id}`;
const t = (name: string) => auth`startup_template.${auth(name)}`;
await auth`insert into ${t('user')} (id, email, "emailVerified", name) values (${userId}, ${`cmp-${id}@example.com`}, true, 'Compare Person')`;
await auth`insert into ${t('organization')} (id, name) values (${orgId}, ${`Compare ${id}`})`;
await auth`insert into ${t('member')} (id, "organizationId", "userId", role) values (${`member_cmp_${id}`}, ${orgId}, ${userId}, 'owner')`;
await auth`insert into ${t('session')} (id, token, "userId", "expiresAt", "activeOrganizationId") values (${`session_cmp_${id}`}, ${token}, ${userId}, now() + interval '1 day', ${orgId})`;
const cookie = encodeURIComponent(
  `${token}.${createHmac('sha256', required('BETTER_AUTH_SECRET')).update(token).digest('base64')}`,
);
const api = process.env.API_URL ?? 'http://localhost:3100';
for (const n of [1, 2, 3, 4, 5]) {
  const response = await fetch(`${api}/api/rpc/links/create`, {
    body: JSON.stringify({
      json: { redirectUrl: `https://example.com/page-${n}` },
    }),
    headers: {
      'content-type': 'application/json',
      cookie: `better-auth.session_token=${cookie}`,
      origin: api,
    },
    method: 'POST',
  });
  if (!response.ok)
    throw new Error(`link ${n}: ${response.status} ${await response.text()}`);
}
await Promise.all([web.end(), auth.end()]);
console.log(cookie);
