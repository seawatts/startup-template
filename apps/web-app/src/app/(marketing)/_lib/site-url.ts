/**
 * The site's own address in links that leave it (previews, feeds). Marketing
 * pages are made at build time, when no host has said its address, so a new
 * app writes its own here.
 */
export const siteUrl =
  process.env.NEXT_PUBLIC_APP_URL ||
  (process.env.NODE_ENV === 'production'
    ? 'https://seawatts.sh'
    : 'http://localhost:3000');
