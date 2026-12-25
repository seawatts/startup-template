import { createFileRoute } from '@tanstack/react-router';
import BlogCard from '~/components/marketing/blog-card';
import { posts } from '~/lib/marketing/blog';
import { siteConfig } from '~/lib/marketing/config';
import { seo } from '~/lib/marketing/seo';

export const Route = createFileRoute('/blog/')({
  component: Blog,
  head: () =>
    seo({
      description: `Latest news and updates from ${siteConfig.name}.`,
      image: posts[0]?.shareImage,
      keywords: siteConfig.keywords,
      path: '/blog',
      title: `Blog | ${siteConfig.name}`,
    }),
});

function Blog() {
  return (
    <>
      <div className="mx-auto w-full max-w-screen-xl px-2.5 lg:px-20 mt-24">
        <div className="text-center py-16">
          <h1 className="text-3xl font-bold text-foreground sm:text-4xl">
            Articles
          </h1>
          <p className="mt-4 text-xl text-muted-foreground">
            Latest news and updates from {siteConfig.name}
          </p>
        </div>
      </div>
      <div className="min-h-[50vh] bg-white/50 shadow-[inset_10px_-50px_94px_0_rgb(199,199,199,0.2)] backdrop-blur-lg">
        <div className="mx-auto grid w-full max-w-screen-xl grid-cols-1 gap-8 px-2.5 py-10 lg:px-20 lg:grid-cols-3">
          {posts.map((data, idx) => (
            <BlogCard data={data} key={data.slug} priority={idx <= 1} />
          ))}
        </div>
      </div>
    </>
  );
}
