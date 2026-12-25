import { createFileRoute } from '@tanstack/react-router';
import { posts } from '~/lib/marketing/blog';
import { publicPages } from '~/lib/marketing/public-pages';
import { absoluteUrl } from '~/lib/marketing/seo';

const entry = (path: string, changed?: string) =>
  `<url><loc>${absoluteUrl(path)}</loc>${changed ? `<lastmod>${changed}</lastmod>` : ''}</url>`;

export const Route = createFileRoute('/sitemap.xml')({
  server: {
    handlers: {
      GET: () =>
        new Response(
          [
            '<?xml version="1.0" encoding="UTF-8"?>',
            '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
            ...publicPages.map((path) => entry(path)),
            ...posts.map((post) =>
              entry(`/blog/${post.slug}`, post.publishedAt),
            ),
            '</urlset>',
          ].join('\n'),
          {
            headers: {
              'Cache-Control': 'public, max-age=3600',
              'Content-Type': 'application/xml',
            },
          },
        ),
    },
  },
});
