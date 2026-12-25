# TanStack Start comparison app

A trial, not a second product app. One TanStack Start server answers the pages, the whole API (`apps/server`'s `createApp`) and the workflows. Nitro builds it for Vercel (functions on the Bun runtime) or as one Bun server for anywhere else. It serves:

- `/`: the marketing home page, built ahead as HTML.
- `/sign-in`, `/sign-up` and `/app/onboarding`.
- `/app/links` and `/app/dashboard`: signed-in pages, rendered per request, reading through oRPC from the browser.

The page components are not copied. `~` points at `apps/web-app/src`, and the Next imports they use (`next/link`, `next/image`, `next/navigation`, `next/web-vitals`, `~/env`) resolve to small adapters in `src/lib/next-compat`. A real move would rewrite those imports instead.

## Results (2026-12-25, 4-core cloud container, local Postgres)

Measured with the two pages alone, before this app served the API, sign-in and workflows. With all of that included, the build takes 13 to 14 s.

Builds and dev servers, from cold:

| | Next.js 16.4 | TanStack Start 1.170 |
| --- | --- | --- |
| Production build, whole Next app (33 pages + API) | 43 s | n/a |
| Production build, the same two pages only | 28–33 s | 5.5–8 s |
| Dev server until both pages answer | 17–21 s | 3–7 s |

Downloads on a first visit (gzip, what the browser fetched):

| Page | Next.js | TanStack Start |
| --- | --- | --- |
| Home: JavaScript | 525 kB | 445 kB |
| Home: fonts | 138 kB | 0 |
| Home: images | 168 kB | 335 kB |
| Home: total | 899 kB | 833 kB |
| Links: JavaScript | 468 kB | 396 kB |
| Links: total | 682 kB | 460 kB |

Time until the page's content is on screen (median of 7 to 9 loads; the Links page counts from navigation until the list rows show):

| Page | Next.js | TanStack Start |
| --- | --- | --- |
| Desktop, home, first visit | 176 ms | 176 ms |
| Desktop, Links, first visit | 525 ms | 415 ms |
| Desktop, Links, repeat visit | 262 ms | 250 ms |
| Phone, home, first visit | 1,580 ms | 650 ms |
| Phone, home, repeat visit | 1,280 ms | 345 ms |
| Phone, Links, first visit | 2,660–2,910 ms | 1,940–2,260 ms |
| Phone, Links, repeat visit | 1,170–1,240 ms | 1,010–1,260 ms |

Desktop is a 40 ms round trip. Phone is 4× CPU slowdown, 150 ms round trip and 9 Mbps.

Notes:

- The fonts are the Next app's `geist` fonts: preloaded on every page, but the CSS never uses them, so the page looks the same without them. That is a template fix either way.
- The images are bigger here because `next/image` resizes them and the adapter does not. TanStack Start has no image service, so a real move needs one (or images sized at build time).
- The phone home page gap is not the fonts: with them blocked, Next.js still took about 1.4 s against 0.6 s. The cause was not traced, and single Next.js loads ranged from 0.7 to 1.7 s.
- These are emulated phones on a local server, not real devices or a hosted deployment.
- PostHog is left out of the timing in both apps. Both ship its library in the main bundle: roughly 110 to 120 kB gzipped, about a quarter of the JavaScript, so loading it later is a win in either framework.
- Tailwind's `@source '../../../apps/**'` in `packages/ui` did not reach the route-group folders through the Vite plugin, so `src/styles.css` names the source folder itself.

## On Vercel

The home page on a separate Vercel deployment against the template's hosted Next.js site, on the same emulated phone (median of 6 first visits, PostHog left out):

| | Next.js 16.4 | TanStack Start |
| --- | --- | --- |
| First content on screen | 892 ms | 772 ms |
| Largest content on screen | 3,440 ms | 2,884 ms |
| Download | 828 kB | 855 kB |

The gap is much smaller than on the local server, so the large phone difference above does not carry over to a real deployment.

## Running it

```sh
bun db:local --admin <local postgres url>        # roles, migrations, URLs
. ./.env.database.local
# build and start the Next app on :3100
cd apps/web-app && bun run build && bun --bun next start -p 3100
# build and start this app, API included, on :3200
cd apps/web-tanstack && bun run build && PORT=3200 APP_URL=http://localhost:3200 bun run start
# a signed-in person with five links, then the timing
COMPARE_COOKIE=$(API_URL=http://localhost:3200 bun apps/web-tanstack/scripts/person.ts) bun apps/web-tanstack/scripts/compare.ts
```
