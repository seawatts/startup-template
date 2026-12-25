import { Badge } from '@seawatts/ui/badge';
import { createFileRoute } from '@tanstack/react-router';
import { CodeBlock } from '~/components/marketing/docs/code-block';
import { readApiReference } from '~/lib/marketing/api-reference';
import { seo } from '~/lib/marketing/seo';

// Generated from the operation catalog at build time: an operation added to
// the catalog appears here with no change to this page.
export const Route = createFileRoute('/docs/reference')({
  component: DocsReferencePage,
  head: () =>
    seo({
      description: 'Every API operation, its input and an example call.',
      path: '/docs/reference',
      title: 'API reference',
    }),
  loader: () => readApiReference(),
  staleTime: Number.POSITIVE_INFINITY,
});

function DocsReferencePage() {
  const operations = Route.useLoaderData();
  return (
    <>
      <h1 className="font-semibold text-3xl tracking-tight">API reference</h1>
      <p className="mt-3 text-muted-foreground">
        {operations.length} operations. Each is a POST to /api/v1/ followed by
        its name, a method of the same name in the SDK, a command in the CLI and
        a tool in the MCP server.
      </p>
      {operations.map((operation) => (
        <section
          className="mt-10 scroll-mt-24 space-y-4"
          id={operation.id}
          key={operation.id}
        >
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-semibold text-xl tracking-tight">
              {operation.title}
            </h2>
            <Badge
              variant={operation.access === 'read' ? 'secondary' : 'default'}
            >
              {operation.access === 'read' ? 'Read' : 'Write'}
            </Badge>
          </div>
          <code className="block break-all text-muted-foreground text-sm">
            {operation.id}
          </code>
          <p className="leading-relaxed">{operation.description}</p>
          {operation.fields.length > 0 && (
            <dl className="divide-y rounded-lg border text-sm">
              {operation.fields.map((field) => (
                <div
                  className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-baseline sm:gap-4"
                  key={field.name}
                >
                  <dt className="font-medium font-mono sm:w-40 sm:shrink-0">
                    {field.name}
                  </dt>
                  <dd className="text-muted-foreground">
                    {field.required ? 'Required' : 'Optional'}: {field.rules}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          <CodeBlock label="Example" text={operation.example} />
        </section>
      ))}
    </>
  );
}
