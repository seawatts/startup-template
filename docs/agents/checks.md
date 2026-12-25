# Checks

Run the smallest check that covers the change while you work, and the full set once before a push. A push that fails in the hook costs minutes; a targeted run costs seconds.

| What changed | Run |
| --- | --- |
| One package's types | `bun run --filter @seawatts/<package> typecheck` |
| One test file | `bun test <path>` from that package |
| A migration, a grant, a policy or which role a query uses | `bun db:local` (migrates a local database and checks isolation), then the isolation test and `bun db:verify` |
| The database client, transactions or the driver patch | `bun db:local && . ./.env.database.local && bun test packages/db/tests/unit` (runs as the real database roles) |
| A screen | `bun test:e2e <file>` against the running app ([tests.md](tests.md)) |
| A screen's speed or its reads | `SPEED=enabled bun test:e2e speed`, before and after |
| Formatting and lint | `bunx biome check --write <paths>` |
| The build's functions load from their traced files | `bun run check:trace` in `apps/web-app`, after a build ([bun.md](bun.md#changing-the-hosted-runtime)) |
| A screen's speed at production's round trip | `bun db:delay <port> 5 <database port> [open ms]`, then run the app against that port ([speed.md](speed.md#measure)) |
| A deployment | `bun check:deploy <url>`: one request to every kind of function |
| Everything, before a merge | `bun premerge` ([merging.md](merging.md)): format, `sdk:check`, the scripts tests, typecheck and the app tests on throwaway Postgres servers, skipping what already passed |

- `bun typecheck` needs the generated Stripe billing ids. `bun typecheck:ci` builds them first; locally run `bun run build --filter @seawatts/stripe` once.
- The pre-commit hook runs Biome on staged files, the commit-msg hook runs commitlint, and the pre-push hook runs `scripts/pre-push.ts` (a gitleaks scan of the pushed commits and the typecheck unless it already passed), `sdk:check` and the two guard tests. Never bypass a hook with `--no-verify` or `LEFTHOOK=0`; fix the cause.
- TypeScript is 7 (the Go compiler, pinned in the root `catalog`): about 5 times faster than 5.9 here and about half the memory (the web app checks in 1.8 s instead of 10.3 s). It has no JavaScript API, so a tool that imports `typescript` breaks on it: use a version that doesn't (Next.js 16.4 or later, knip 6 or later), and check a new tool before adding it. `baseUrl` is gone (write `paths` relative, `./src/*`), and unresolved side-effect imports are errors (`apps/web-app/src/css.d.ts` declares stylesheets).
- Each project uses TypeScript's default four checkers. Once a project reaches a large router, set `"checkers": 1` in its tsconfig: each checker infers the router again, so four cost about three times the memory for no gain (in Shuffl, 1.8 GB and 23.6 s with one checker against 5.1 GB and 25.7 s with four). Get speed from running separate projects at once instead (Turborepo's concurrency: Shuffl's nine-project typecheck took 121 s one at a time and 53 s three at a time).
- TypeScript 7.1 flags an inferred type that names a package you only depend on through another (TS2883): give that export an explicit return type. Code that uses TypeScript's own API imports `typescript/ast` and `typescript/async`, not the `unstable` paths of 7.0.
- Never run two heavy commands at once (a push and a full typecheck, two suites). Each one can take most of a small machine's memory, and a suite that dies with no failing test named was usually killed for memory: check before chasing a code cause.
- One push when the change is done. Don't push per fix.
- Pull requests run the Typecheck & Format workflow in GitHub Actions. Don't add Actions jobs without measuring their minutes.
- Test files that need a migrated database read `TEST_POSTGRES_URL` and skip without it. Locally `bun db:local` writes it; under `bun premerge` the unit preload (`tooling/testing/src/unit-env.ts`) makes one on each throwaway server. Each worktree can keep its own database: `bun db:local --admin <url> --database <worktree name>`.
- In a cloud session the hook starts PostgreSQL and runs `bun db:local` in the background; wait for `/var/tmp/template-cloud/ready` before a database test.
- Report what actually ran. A documentation-only change does not need the application suites.
