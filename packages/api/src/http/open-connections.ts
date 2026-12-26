import { authConnection } from '@seawatts/db/auth-client';
import { connection } from '@seawatts/db/client';
import { poolMax } from '@seawatts/db/connection-config';

// The roles a request uses. Two roles that share a URL share one pool.
const pools = () => [...new Set([connection, authConnection])];

/**
 * A pool's worth of queries per role at once, outside any transaction, so
 * each pool opens (or keeps) every connection it may hold: a screen's reads
 * arrive together, and every connection a pool has to open while they wait
 * costs a TLS handshake and the role's password check (about 250 ms through
 * a pooler). A pooler client connection holds no Postgres backend while
 * idle, so keeping them open costs the database nothing.
 */
export const fillPools = () =>
  pools().flatMap((sql) =>
    Array.from({ length: poolMax() }, () => sql`select 1`),
  );

/**
 * Opens each role's connections now, not when the first page asks. A
 * failure here is not a request's: the first read reports its own. Only a
 * code is logged, never the connection's details.
 */
export function openPools(
  service: string,
  open: () => Promise<unknown>[] = fillPools,
) {
  Promise.all(open()).catch((error: unknown) =>
    console.error(
      JSON.stringify({
        area: 'rpc.warm',
        code: (error as { code?: string })?.code ?? 'CONNECT_FAILED',
        service,
      }),
    ),
  );
}

/** One query per role: throws when the database can't be reached. */
export const databasesAnswer = () =>
  Promise.all(pools().map((sql) => sql`select 1`));
