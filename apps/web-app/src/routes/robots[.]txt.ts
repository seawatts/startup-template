import { createFileRoute } from '@tanstack/react-router';
import { absoluteUrl } from '~/lib/marketing/seo';

export const Route = createFileRoute('/robots.txt')({
  server: {
    handlers: {
      GET: () =>
        new Response(
          [
            'User-agent: *',
            'Allow: /',
            'Disallow: /app',
            'Disallow: /api/',
            '',
            `Sitemap: ${absoluteUrl('/sitemap.xml')}`,
            '',
          ].join('\n'),
          {
            headers: {
              'Cache-Control': 'public, max-age=3600',
              'Content-Type': 'text/plain',
            },
          },
        ),
    },
  },
});
