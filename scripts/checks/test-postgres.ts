// The throwaway Postgres servers a check with `needsDatabase` runs against,
// one per test process. A role belongs to a whole server, so files that sign
// in as the app's own roles and set their passwords lock each other out when
// they run side by side on one server ("tuple concurrently updated", a wrong
// password). Each process gets its own server and none of the tests has to
// know (tooling/testing/src/unit-env.ts hands them out).
//
// They hold only test databases, so they trade crash safety for speed, and
// stay up between runs.
import {
  chownSync,
  existsSync,
  mkdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

/** Its own block of ports, so two projects on one Mac never meet. */
const FIRST_PORT = 44000 + ((Bun.hash.crc32('seawatts') % 900) + 1) * 10;

/** Postgres's own programs, newest first, or undefined when not installed. */
function postgresBin(): string | undefined {
  return [17, 16]
    .flatMap((version) => [
      `/usr/lib/postgresql/${version}/bin`,
      `/opt/homebrew/opt/postgresql@${version}/bin`,
      `/usr/local/opt/postgresql@${version}/bin`,
    ])
    .find((bin) => existsSync(join(bin, 'initdb')));
}

const home = () =>
  process.env.SEAWATTS_TEST_POSTGRES_DIR ??
  (process.getuid?.() === 0
    ? '/var/tmp/seawatts-test-postgres'
    : join(homedir(), '.cache', 'seawatts-test-postgres'));

/** Postgres refuses to run as root, so root runs it as `postgres`. */
function runAsOwner(command: string[]): Promise<number> {
  const root = process.getuid?.() === 0;
  return Bun.spawn(
    root ? ['runuser', '-u', 'postgres', '--', ...command] : command,
    {
      cwd: '/',
      // On a Mac, Postgres won't start from a shell that names no locale.
      env: { ...process.env, LC_ALL: 'C' },
      stderr: 'ignore',
      stdin: 'ignore',
      stdout: 'ignore',
    },
  ).exited;
}

async function startOne(bin: string, index: number): Promise<string> {
  const port = FIRST_PORT + index;
  const data = join(home(), String(index));
  const run = (program: string, ...args: string[]) =>
    runAsOwner([join(bin, program), ...args]);
  if ((await run('pg_ctl', '-D', data, 'status')) !== 0) {
    if (!existsSync(join(data, 'PG_VERSION'))) {
      rmSync(data, { force: true, recursive: true });
      const made = await run(
        'initdb',
        ...['-D', data, '-U', 'postgres', '--encoding=UTF8'],
        `--pwfile=${join(home(), 'password')}`,
        // Tests check that a role needs its password over TCP.
        ...['--auth-local=trust', '--auth-host=scram-sha-256', '--no-sync'],
      );
      if (made !== 0) throw new Error(`initdb failed for ${data}`);
    }
    const options = [
      `-p ${port} -k ${home()}`,
      '-c listen_addresses=127.0.0.1',
      '-c fsync=off -c synchronous_commit=off -c full_page_writes=off',
    ].join(' ');
    const started = await run(
      'pg_ctl',
      ...['-D', data, '-w', '-l', join(data, 'server.log')],
      ...['-o', options, 'start'],
    );
    if (started !== 0)
      throw new Error(
        `A test Postgres did not start; see ${join(data, 'server.log')}`,
      );
  }
  return `postgres://postgres:postgres@127.0.0.1:${port}/postgres`;
}

/**
 * Starts `count` servers, or reuses the ones already up, and returns their
 * admin addresses. Undefined where Postgres isn't installed.
 */
export async function testPostgres(
  count: number,
): Promise<string[] | undefined> {
  const bin = postgresBin();
  if (!bin) return undefined;
  mkdirSync(home(), { recursive: true });
  // Not a secret: the servers listen on this machine only.
  writeFileSync(join(home(), 'password'), 'postgres\n');
  if (process.getuid?.() === 0) {
    const id = Bun.spawnSync(['id', '-u', 'postgres']).stdout.toString();
    const group = Bun.spawnSync(['id', '-g', 'postgres']).stdout.toString();
    chownSync(home(), Number(id), Number(group));
  }
  return Promise.all(
    Array.from({ length: count }, (_, index) => startOne(bin, index)),
  );
}

if (import.meta.main) {
  const urls = await testPostgres(Number(process.argv[2] ?? 1));
  if (!urls) {
    console.error('Postgres 16 or 17 is not installed.');
    process.exit(1);
  }
  for (const url of urls) console.info(url);
}
