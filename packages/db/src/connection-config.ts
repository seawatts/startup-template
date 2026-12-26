type Environment = Record<string, string | undefined>;

const loopback = ['localhost', '127.0.0.1', '[::1]'];

/** TLS off for a loopback database, verified TLS everywhere else. */
export function databaseTls(url: string, env: Environment = process.env) {
  if (loopback.includes(new URL(url).hostname)) return false;
  return {
    ...(env.DATABASE_CA_CERT ? { ca: env.DATABASE_CA_CERT } : {}),
    rejectUnauthorized: true,
  } as const;
}

// Connections per server and role. Behind a transaction pooler this bounds our
// share of the pooler's client limit; next to the database it bounds real
// Postgres connections. DATABASE_POOL_MAX overrides it.
export const defaultPoolMax = 10;
export function poolMax(value = process.env.DATABASE_POOL_MAX) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= 50
    ? parsed
    : defaultPoolMax;
}

/**
 * Seconds a free connection stays open. The database is beside the app, where
 * opening one takes milliseconds and an idle one is a Postgres backend, so it
 * is short. It also lets a one-off command that never closes its pool exit.
 */
export const idleTimeout = 20;
