import { formatDate } from '@seawatts/ui/lib/format-date';
import { createFileRoute, notFound } from '@tanstack/react-router';
import { Image } from '~/components/image';
import Author from '~/components/marketing/blog-author';
import { CTASection } from '~/components/marketing/sections/cta-section';
import authorPicture from '~/images/author.jpg?w=40;80&format=webp&as=img';
import { readPost } from '~/lib/marketing/blog';
import { siteConfig } from '~/lib/marketing/config';
import { absoluteUrl, seo } from '~/lib/marketing/seo';

export const Route = createFileRoute('/blog/$slug')({
  component: BlogPost,
  // Before `head`, which gets its types from it.
  loader: async ({ params }) => {
    const post = await readPost(params.slug);
    if (!post) throw notFound();
    return post;
  },
  head: ({ loaderData }) =>
    loaderData
      ? seo({
          description: loaderData.summary,
          image: loaderData.shareImage,
          path: `/blog/${loaderData.slug}`,
          publishedAt: loaderData.publishedAt,
          title: loaderData.title,
        })
      : {},
});

function BlogPost() {
  const post = Route.useLoaderData();
  return (
    <section id="blog">
      <script
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'BlogPosting',
            author: {
              '@type': 'Person',
              name: siteConfig.name,
            },
            dateModified: post.publishedAt,
            datePublished: post.publishedAt,
            description: post.summary,
            headline: post.title,
            image: post.shareImage && absoluteUrl(post.shareImage),
            url: absoluteUrl(`/blog/${post.slug}`),
          }),
        }}
        suppressHydrationWarning
        type="application/ld+json"
      />
      <div className="mx-auto w-full max-w-[800px] px-4 sm:px-6 lg:px-8 space-y-4 my-12">
        {post.image && (
          <div className="mb-8">
            <Image
              alt={post.title}
              className="w-full h-auto rounded-lg border shadow-md"
              priority
              sizes="(min-width: 800px) 800px, 100vw"
              src={post.image}
            />
          </div>
        )}
        <div className="flex flex-col">
          <h1 className="title font-medium text-3xl tracking-tighter">
            {post.title}
          </h1>
        </div>
        <div className="flex justify-between items-center text-sm">
          <div className="flex items-center space-x-2">
            <time className="text-sm text-gray-500" dateTime={post.publishedAt}>
              {formatDate(post.publishedAt)}
            </time>
          </div>
        </div>
        <div className="flex items-center space-x-2">
          <Author
            image={authorPicture}
            name={post.author}
            twitterUsername={post.author}
          />
        </div>
        <article
          className="prose prose-lg dark:prose-invert mx-auto max-w-full prose-headings:font-semibold prose-a:text-primary hover:prose-a:text-primary/80 prose-img:rounded-lg prose-img:border prose-img:shadow-md"
          dangerouslySetInnerHTML={{ __html: post.html }}
        />
      </div>
      <CTASection />
    </section>
  );
}
