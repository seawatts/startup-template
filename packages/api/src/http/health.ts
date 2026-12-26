// Whether this server can do its work, for the host that asks before it
// sends people here (GET /api/health). A server that starts without a
// setting it needs, or can't reach its database, answers 503, so a deploy
// stops there and the version before it stays. The answer names the part that
// failed; what went wrong is in the log, without a value.

type Check = () => Promise<unknown>;

const checks: Record<string, Check> = {
  database: async () => {
    const { databasesAnswer } = await import('./open-connections');
    await databasesAnswer();
  },
  // Throws when the settings for sessions and sign-in are missing.
  settings: () => import('@seawatts/auth/session-options'),
};

async function run(parts: Record<string, Check>) {
  const failed: string[] = [];
  await Promise.all(
    Object.entries(parts).map(async ([part, check]) => {
      try {
        await check();
      } catch (error) {
        failed.push(part);
        console.error(
          JSON.stringify({
            code:
              (error as { code?: string })?.code ??
              (error instanceof Error ? error.name : 'UNKNOWN'),
            event: 'health.failed',
            part,
          }),
        );
      }
    }),
  );
  return failed.sort();
}

let asking: Promise<string[]> | undefined;

/** Callers at the same moment share one check: anyone may ask. */
export async function handleHealth(parts = checks) {
  const mine = asking ?? run(parts);
  asking = mine;
  const failed = await mine.finally(() => {
    asking = undefined;
  });
  return Response.json(
    failed.length === 0
      ? { status: 'healthy' }
      : { failed, status: 'unhealthy' },
    {
      headers: { 'Cache-Control': 'no-store' },
      status: failed.length === 0 ? 200 : 503,
    },
  );
}
