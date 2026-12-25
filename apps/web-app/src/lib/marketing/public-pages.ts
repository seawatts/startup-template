import { docsNav } from './docs.ts';

// The pages anyone can open, built ahead as HTML (vite.config.ts) and listed
// in the sitemap (routes/sitemap[.]xml.ts). Blog posts are added from
// content/ by both. A new public page goes here.
export const publicPages = [
  '/',
  '/blog',
  '/comparisons',
  ...docsNav.map((item) => item.href),
  '/glossary',
  '/oss-friends',
  '/privacy-policy',
  '/terms-of-service',
];
