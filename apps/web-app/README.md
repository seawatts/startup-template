# Web app

One TanStack Start app: marketing, docs and blog at `/`, the product at `/app`, and the API at `/api`, all served by one Nitro server (a Vercel function on Vercel, a Bun server anywhere else).

```bash
bun dev:web                         # from the repository root
bun run build && bun run start      # the built app, in this folder
bun run check:build                 # the built app answers from its own files alone
```

- `src/routes`: one file per page; the folder is the address. `routeTree.gen.ts` is generated.
- `src/components/app`, `src/components/marketing`: what the pages show.
- `src/server`: the API entry, server start and error reports.
- `content`: blog posts. `src/images`: pictures, resized by the build.

How it is put together: [docs/agents/web-app.md](../../docs/agents/web-app.md).
