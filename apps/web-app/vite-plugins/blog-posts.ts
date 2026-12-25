import { basename, extname } from 'node:path'; // Bun has no path primitive
import rehypePrettyCode from 'rehype-pretty-code';
import rehypeStringify from 'rehype-stringify';
import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import remarkRehype from 'remark-rehype';
import { unified } from 'unified';
import type { Plugin } from 'vite';

const frontmatterBlock = /^---\s*([\s\S]*?)\s*---/;

/** `key: value` lines between two `---`; quotes around a value are dropped. */
export function parsePost(source: string) {
  const lines = frontmatterBlock.exec(source)?.[1]?.split('\n') ?? [];
  const details: Record<string, string> = {};
  for (const line of lines) {
    const colon = line.indexOf(':');
    if (colon < 0) continue;
    details[line.slice(0, colon).trim()] = line
      .slice(colon + 1)
      .trim()
      .replace(/^(['"])(.*)\1$/, '$2');
  }
  return { details, markdown: source.replace(frontmatterBlock, '').trim() };
}

export const markdownToHtml = async (markdown: string) =>
  String(
    await unified()
      .use(remarkParse)
      .use(remarkGfm)
      .use(remarkRehype)
      .use(rehypePrettyCode, {
        keepBackground: false,
        theme: { dark: 'min-dark', light: 'min-light' },
      })
      .use(rehypeStringify)
      .process(markdown),
  );

/**
 * Turns content/*.mdx into modules (src/lib/marketing/blog.ts):
 * `post.mdx?details` is the frontmatter with its picture resized,
 * `post.mdx?html` the text as highlighted HTML. The `image` in the
 * frontmatter names a file in src/images.
 */
export const blogPosts = (): Plugin => ({
  enforce: 'pre',
  name: 'blog-posts',
  async transform(source, id) {
    const [file = '', query = ''] = id.split('?');
    if (!file.endsWith('.mdx')) return null;
    const { details, markdown } = parsePost(source);
    if (query.startsWith('html'))
      return {
        code: `export default ${JSON.stringify(await markdownToHtml(markdown))};`,
        map: null,
        moduleType: 'js',
      };
    const { image, ...rest } = details;
    const post = JSON.stringify({
      ...rest,
      slug: basename(file, extname(file)),
    });
    return {
      code: image
        ? `import image from ${JSON.stringify(`/src/images/${image}?w=640;1200&format=webp&as=img`)};
import shareImage from ${JSON.stringify(`/src/images/${image}?w=1200&format=jpg&imagetools`)};
export default { ...${post}, image, shareImage };`
        : `export default ${post};`,
      map: null,
      moduleType: 'js',
    };
  },
});
