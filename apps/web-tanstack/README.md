# TanStack Start comparison app

A measurement, not a second product app. It serves two pages of `apps/web-app` with TanStack Start on Bun, so they can be timed against Next.js on the same API and database:

- `/`: the marketing home page, built ahead as HTML.
- `/app/links`: the signed-in Links page, rendered per request, reading through oRPC from the browser.

The page components are not copied. `~` points at `apps/web-app/src`, and the Next imports they use (`next/link`, `next/image`, `next/navigation`, `next/web-vitals`, `~/env`) resolve to small adapters in `src/lib/next-compat`. A real move would rewrite those imports instead.

## Results (2026-12-25, 4-core cloud container, local Postgres)

Measured while the API still ran inside the Next app; this app now talks to the standalone Bun API server in `apps/server`, so it runs with no Next.js at all.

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

## Running it

```sh
bun db:local --admin <local postgres url>        # roles, migrations, URLs
. ./.env.database.local
# the standalone Bun API server on :3001, trusting this app's origin
APP_URL=http://localhost:3200 bun run --cwd apps/server dev
# build and start the Next app on :3100
cd apps/web-app && bun run build && bun --bun next start -p 3100
# build and start this app on :3200 (proxies /api to API_URL, default :3001)
cd apps/web-tanstack && bun run build && bun run start
# a signed-in person with five links, then the timing
COMPARE_COOKIE=$(bun apps/web-tanstack/scripts/person.ts) bun apps/web-tanstack/scripts/compare.ts
```

`VITE_API_URL` points the browser at a separate API server once the API moves to its own Bun server; empty means the same origin.
