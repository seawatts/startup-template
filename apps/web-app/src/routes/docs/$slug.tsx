import { createFileRoute, notFound } from '@tanstack/react-router';
import { CodeBlock } from '~/components/marketing/docs/code-block';
import { docsGuides } from '~/lib/marketing/docs';
import { seo } from '~/lib/marketing/seo';

export const Route = createFileRoute('/docs/$slug')({
  component: DocsGuidePage,
  // Before `head`, which gets its types from it.
  loader: ({ params }) => {
    const guide = docsGuides.find(({ slug }) => slug === params.slug);
    if (!guide) throw notFound();
    return guide;
  },
  head: ({ loaderData, params }) =>
    loaderData
      ? seo({
          description: loaderData.summary,
          path: `/docs/${params.slug}`,
          title: loaderData.title,
        })
      : {},
});

function DocsGuidePage() {
  const guide = Route.useLoaderData();
  return (
    <>
      <h1 className="font-semibold text-3xl tracking-tight">{guide.title}</h1>
      <p className="mt-3 text-muted-foreground">{guide.summary}</p>
      {guide.sections.map((section) => (
        <section className="mt-10 space-y-4" key={section.heading}>
          <h2 className="font-semibold text-xl tracking-tight">
            {section.heading}
          </h2>
          {section.body.map((paragraph) => (
            <p className="leading-relaxed" key={paragraph}>
              {paragraph}
            </p>
          ))}
          {section.code && <CodeBlock {...section.code} />}
        </section>
      ))}
    </>
  );
}
