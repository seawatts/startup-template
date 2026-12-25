/**
 * Work that runs after the answer is sent, such as noting when an API key
 * was last used. The web app passes the host's `waitUntil`; the API server passes a
 * tracker it waits on before it stops (apps/server/src/later.ts). Never a bare
 * promise: a host that froze or stopped would drop it.
 */
export type Later = (task: () => Promise<unknown>) => void;
