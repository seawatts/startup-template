import postgres from 'postgres';
import { migrateDatabase } from './migrate';
import { ensureRoles, type Job, roleUrl } from './roles';

/**
 * A migrated database on a throwaway test server, reached as the real login
 * roles, for the test files that need one (TEST_POSTGRES_URL). The checks
 * start one server per test process (scripts/checks/test-postgres.ts) and
 * the unit preload calls this once per process. Never for a server that
 * keeps data: it resets the roles' passwords.
 */
export async function prepareTestDatabase(
  serverUrl: string,
): Promise<Record<Job, string>> {
  const name = 'app_test';
  const server = postgres(serverUrl, { max: 1, onnotice: () => undefined });
  const [found] =
    await server`select 1 from pg_database where datname = ${name}`;
  if (!found) await server.unsafe(`create database "${name}"`);
  await server.end();
  const url = new URL(serverUrl);
  url.pathname = `/${name}`;
  const admin = postgres(url.toString(), { max: 1, onnotice: () => undefined });
  const roles = await ensureRoles(admin, { resetPasswords: true });
  await admin.end();
  const urls = Object.fromEntries(
    roles.map((role) => [
      role.job,
      roleUrl(url.toString(), role.job, role.password ?? ''),
    ]),
  ) as Record<Job, string>;
  await migrateDatabase(urls.migrator);
  return urls;
}
