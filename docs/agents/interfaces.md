# Every interface

A capability is not finished when its page works. One list, the operation catalog in `packages/api-contracts/src/operations.ts`, decides what an API key can do, and every public interface is generated from it. Nothing is written per interface.

| Interface | Where | Built from the catalog by |
| --- | --- | --- |
| REST | `POST /api/v1/<id>` (a read with no input also answers GET) | `packages/api/src/http/public-api.ts` |
| OpenAPI 3.1 | `GET /api/v1/openapi.json` | `packages/api/src/openapi.ts` |
| SDK | `createSdk()` in `packages/sdk` | the contract's input and output types: `sdk.<area>.<name>(input)` |
| CLI | `<cli> api <id> --field value` | `apps/cli/src/lib/api-command/run.ts`, from the contract it is built with |
| MCP server | `/api/mcp`, one tool per operation, on the official SDK (`@modelcontextprotocol/server`) | `packages/api/src/mcp.ts` |
| Docs | `/docs/reference` | `apps/web-app/src/app/(marketing)/docs/reference/page.tsx` |

The Links area (`packages/api/src/router/links.ts`) is the worked example: every procedure is in the catalog, so `links.list`, `links.create`, `links.setActive` and `links.delete` exist in the app, at `/api/v1/links.list`, in OpenAPI, as `sdk.links.list()`, as `<cli> api links.create`, and as MCP tools.

## Adding or changing a procedure

Every procedure in the app router is in exactly one of two places; `packages/api/tests/operations.test.ts` fails until it is.

- `operations`: an API key may call it. Give it a `title` (a few words) and a `description` of one or two sentences that a person or a model could choose by: what it returns or changes, and any limit. Set `access` to `read` for a GET procedure and `write` otherwise, and `destructive: true` for a write that removes something or cannot be undone.
- `sessionOnly`: it stays in the signed-in app. Give the reason in a sentence. Typical reasons: it manages credentials, it opens a browser page, it is a form helper, it is a billing decision.

Then call it once for real, not only from the page: `curl` it, or `<cli> api <id>`, against the running app. Say in the pull request which interfaces you called.

## MCP

`packages/api/src/mcp.ts` builds a stateless server on `@modelcontextprotocol/server` for each request: `tools/list` from the catalog, `tools/call` through the same `callOperation` as REST. A tool whose answer is an object carries the contract's output schema and returns `structuredContent`, so a client can check it; a list answers as text. `tests/mcp.test.ts` and `tests/contract.test.ts` connect with the official client.

### Signing in from an AI app (OAuth)

Claude and other apps connect to `/api/mcp` with OAuth instead of a pasted key (`services/connected-apps.ts`, `http/oauth.ts`). An unauthenticated MCP call answers 401 with `WWW-Authenticate: Bearer resource_metadata=…` (RFC 9728); the app reads `/.well-known/oauth-protected-resource` and `/.well-known/oauth-authorization-server`, registers itself (`/api/oauth/register`, RFC 7591: the client id is the app's name and redirect addresses, signed, so nothing is stored), and sends the person to `/app/connect`, where they choose an organization and press Allow. The code (five minutes, PKCE S256 only, once) swaps at `/api/oauth/token` for an hour's access token (`sto_`) and a 30-day refresh token (`str_`). Each refresh spends the old one; one used again after a minute's grace was copied, so the connection ends. A connection is an API key row named "<App> (connected app)": it shows and turns off on the API keys page, and every operation sees it as that key. Codes and tokens are stored only as sha256 hashes in the tenant tables `oauthCodes` and `oauthTokens`, found before the tenant is known through security-definer lookups (migration 0005). `/api/oauth/revoke` (RFC 7009) ends the connection. Tests: `packages/api/tests/connected-apps.test.ts` (database) and `apps/web-app/e2e/connect.e2e.ts` (the consent page).

### The Chrome extension

`apps/chrome-extension` (WXT, React, `@seawatts/ui`) is one more connected app: it registers with `chrome.identity.getRedirectURL()` (`https://<extension id>.chromiumapp.org/`), opens `/app/connect` with `chrome.identity.launchWebAuthFlow`, keeps the tokens in `chrome.storage.local`, and calls the public API through the SDK with a `fetch` that adds the access token and renews it (`src/auth.ts`, tested without Chrome in `src/auth.test.ts`). Sign out revokes the refresh token. `WXT_APP_URL` picks the web app at build time (`http://localhost:3000` unless given) and is the only host the extension may reach. `bun --filter @seawatts/chrome-extension dev` opens Chrome with it loaded; `build` and `zip` make the store upload.

## The contract package

`@seawatts/api-contracts` is the public API on its own, with no server code: `operations.ts` (ids, titles, access), `schemas.ts` (each operation's zod input and output), `contract.ts` (an oRPC contract of them) and `describe.ts` (the JSON Schema that REST, OpenAPI, MCP and the docs print). The SDK and the CLI depend on it alone, so they ship without the server.

- A procedure's router imports its input schema from `schemas.ts`; `operations.test.ts` fails when they differ.
- Every answer an API key gets is cut to the output schema (`publicOutput`), so a column added to a table never leaks through the public API. Add a field to the output schema to publish it. `tests/contract.test.ts` calls every operation against a real database and checks a secret column stays out.

## Releases

`released-operations.json` records a fingerprint of every operation's access, input and output at the last release. `bun sdk:check` (pre-push) fails when an operation changed and the version did not.

- `bun sdk:version X.Y.Z` bumps the contract, the SDK and the CLI together, rewrites the record and adds a section to `docs/sdk-changelog.md`; edit that section into plain words for users.
- A changed or removed operation needs a major version (a minor while the major is 0); an added one needs a minor.
- Merging the bump publishes both packages to npm (`.github/workflows/sdk-publish.yml`, `scripts/sdk/publish.ts`), once the repository variable `SDK_PUBLISH` is `enabled` and the `NPM_TOKEN` secret is set. `bun scripts/sdk/publish.ts --dry-run` shows what would ship.
- `bun run --cwd apps/cli build:binary` builds the CLI as one file with `bun build --compile`.

## Rules the catalog relies on

- An operation's input is a zod object (or nothing). The MCP tool schema, the CLI's flags and the reference page's field list all come from it, so describe limits in the schema (`.min`, `.max`, `.default`) and not only in code.
- An API key acts as the person who created it, inside the key's organization (`packages/api/src/api-key-context.ts`). A procedure must scope by `context.auth.orgId` or `context.auth.userId`, never by an id from the input alone. Nothing the caller sends chooses the actor.
- Only catalog ids are callable through a key. A procedure left out cannot be reached by guessing its name.
- The public API accepts only an API key. A browser session is not a credential there, so another site's page cannot use someone's cookie against it.
- Errors: throw `ORPCError` with a message that is safe to show. REST returns it as `{ error: { code, message } }`, the SDK throws `SdkError`, the CLI prints it and exits 1, and MCP returns it as a tool error the model can act on. Anything else is a plain 500 with no detail.
- Public copy (titles, descriptions, the docs guides in `_lib/docs.ts`) follows `copy.md` and `public-references.md`.

## Not included yet

Per-key permissions (every key can call the whole catalog) and rate limits. Add them when a product needs them; the catalog entry is where a permission or a limit would be declared.
