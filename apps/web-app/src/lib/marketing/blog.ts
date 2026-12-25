import type { Picture } from '~/components/image';

// Blog posts are Markdown files in content/, turned into HTML by the build
// (vite-plugins/blog-posts.ts), so no server or browser loads the Markdown and
// highlighting code.

export type Post = {
  author: string;
  image?: Picture;
  publishedAt: string;
  /** The picture for share previews. */
  shareImage?: string;
  slug: string;
  summary: string;
  title: string;
};

const details = import.meta.glob<Post>('../../../content/*.mdx', {
  eager: true,
  import: 'default',
  query: '?details',
});
const bodies = import.meta.glob<string>('../../../content/*.mdx', {
  import: 'default',
  query: '?html',
});

/** Every post, newest first. */
export const posts = Object.values(details).sort((a, b) =>
  b.publishedAt.localeCompare(a.publishedAt),
);

/** One post with its text as HTML, or null when there is no such post. */
export async function readPost(slug: string) {
  const post = posts.find((candidate) => candidate.slug === slug);
  const body = await bodies[`../../../content/${slug}.mdx`]?.();
  return post && body ? { ...post, html: body } : null;
}
