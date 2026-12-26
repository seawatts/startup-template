# Agent guides

[CLAUDE.md](../../CLAUDE.md) states every rule in a line or two. Each file here holds the detail for one of them; read the one for the area a change touches. Keep a rule's one-liner in CLAUDE.md and its detail here in step: a new rule gets both.

| File | Read it when |
| --- | --- |
| [checks.md](checks.md) | Running tests or type checks while you work |
| [merging.md](merging.md) | Pushing and merging: `bun premerge`, `bun pr:merge`, checks that skip what passed, the issue line |
| [issues.md](issues.md) | Filing or picking up an issue |
| [bun.md](bun.md) | Adding a script, a dependency or a Node import; anything about the runtime |
| [imports.md](imports.md) | Adding modules, package entries or imports |
| [database.md](database.md) | Touching the schema, the database client, transactions or after-response work |
| [database-roles.md](database-roles.md) | Adding a table or a function, reading tenant rows, anything about roles, grants or row-level security |
| [new-app.md](new-app.md) | Starting an app from this template |
| [analytics-internal.md](analytics-internal.md) | Adding a feature, a save, or anything staff will want to see per customer |
| [api.md](api.md) | Reading or writing any data, adding a feature end to end, touching the `/api/rpc` route or how the session is read |
| [sign-in.md](sign-in.md) | Touching how people sign in, the sign-in screens, or session cookies |
| [interfaces.md](interfaces.md) | Adding or changing a procedure: the catalog that feeds REST, OpenAPI, the SDK, the CLI, MCP and the docs reference |
| [events.md](events.md) | A save that causes other work, anything scheduled for later, a cron, or a read tempted to write |
| [ai.md](ai.md) | Calling a model |
| [hosting.md](hosting.md) | Adding a setting or an outside service, anything about where the app runs |
| [server.md](server.md) | The standalone API server, workflows on our own machine |
| [observability.md](observability.md) | Reporting an error, adding an event or a log line, tracing a model call, setting up alerts |
| [error-triage.md](error-triage.md) | Setting up the daily error triage routine for an app built from this template, or fixing an error it filed |
| [project-setup skill](../../.claude/skills/project-setup/SKILL.md) | Starting an app from this template, or adding merge checks, a release workflow, iPhone builds and TestFlight, scheduled runs, stress tests or a Mac cleanup to one |
| [releases.md](releases.md) | Shipping to production, rolling back, bumping or patching a dependency, adding a build-time check |
| [speed.md](speed.md) | Making a screen or a save faster, or adding reads to a hot path |
| [tests.md](tests.md) | Adding or moving a test, running the browser tests, measuring a screen's speed |
| [ui.md](ui.md) | Any visible change: themes, phone layout, loading states, saves |
| [buttons.md](buttons.md) | Adding an action, link or button anywhere, including email |
| [copy.md](copy.md) | Writing or editing marketing or docs copy |
| [secrets.md](secrets.md) | Anything that needs a key, token or database URL |
| [public-references.md](public-references.md) | Writing anything public: no issue numbers or repository links |
| [pull-requests.md](pull-requests.md) | Opening, merging and closing out a pull request and its issues |

A product built from this template adds its own files here (product direction, analytics, demo data) and removes the rules it does not want. Keep CLAUDE.md under about 10 KB: it loads into every session, and the detail files do not.
