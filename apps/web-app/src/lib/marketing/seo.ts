import { siteConfig } from './config';

/** The address of a page or picture for apps that read it from outside. */
export const absoluteUrl = (path: string) =>
  new URL(path, siteConfig.url).toString();

/**
 * A public page's title, description and share preview, for a route's
 * `head`. The root route (routes/__root.tsx) holds the defaults; a page's
 * own tags replace them by name.
 */
export function seo({
  description,
  image,
  keywords,
  path,
  publishedAt,
  title,
}: {
  description?: string;
  /** The address of a JPEG or PNG about 1200 by 630. */
  image?: string;
  keywords?: string[];
  path: string;
  /** Set on an article. */
  publishedAt?: string;
  title: string;
}) {
  const url = absoluteUrl(path);
  return {
    links: [{ href: url, rel: 'canonical' }],
    meta: [
      { title },
      { content: title, property: 'og:title' },
      { content: title, name: 'twitter:title' },
      { content: url, property: 'og:url' },
      { content: publishedAt ? 'article' : 'website', property: 'og:type' },
      ...(description
        ? [
            { content: description, name: 'description' },
            { content: description, property: 'og:description' },
            { content: description, name: 'twitter:description' },
          ]
        : []),
      ...(image
        ? [
            { content: absoluteUrl(image), property: 'og:image' },
            { content: absoluteUrl(image), name: 'twitter:image' },
          ]
        : []),
      ...(keywords ? [{ content: keywords.join(', '), name: 'keywords' }] : []),
      ...(publishedAt
        ? [{ content: publishedAt, property: 'article:published_time' }]
        : []),
    ],
  };
}
