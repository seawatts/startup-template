type Handler = (request: Request) => Response | Promise<Response>;

// The workflow queue's routes, from the bundle `bun run build` writes
// (`workflow build`, which finds the workflows this server's code imports).
// The server refuses to start without it: events would pile up unrun.
export async function loadWorkflowRoutes(
  dir = new URL('../.well-known/workflow/v1/', import.meta.url),
) {
  const flowFile = new URL('flow.mjs', dir);
  if (!(await Bun.file(flowFile).exists()))
    throw new Error(
      'No workflow bundle: run `bun run build` in apps/server first.',
    );
  const flow = (await import(flowFile.href)) as { POST: Handler };
  const webhook = (await import(new URL('webhook.mjs', dir).href)) as Record<
    string,
    Handler | undefined
  >;
  return {
    flow: flow.POST,
    webhook: (request: Request) =>
      webhook[request.method]?.(request) ??
      new Response('Method not allowed', { status: 405 }),
  };
}
