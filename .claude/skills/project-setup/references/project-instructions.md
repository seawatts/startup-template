# Project instructions to paste

Fill in the brackets, drop what doesn't apply, and give it to the owner to save as the Claude project's instructions.

```
[App] standing rules ([owner] is the only person here and doesn't review code).
- Threads drive their own work to merged: one issue, one pull request (Closes #N), the affected checks plus `bun premerge`, then merge when green.
- [Owner] types a go in this project, each time, before: a migration that changes or deletes production data, roles or row-level security; hosting settings, variables, domains or DNS; anything that reaches a real user; billing or other paid changes; live database or provider changes; deleting an account or key; posting anywhere public.
- The repository is [public / private]. Never put an unfixed security finding, customer data, user counts, database addresses or internal ids in issues, pull requests, commits or comments.
- Never read customer content into chat, issues, memory or logs. Use the demo data for tests and screenshots.
- The app's keys live only in Seacloud (`sc secret set`). Never print a value, and never ask for a key to build or test: made-up values do (docs/agents/secrets.md).
- Bun everywhere. Never paid runners.
- iPhone builds and tests go only through the queue (`bun ios:*`). Never boot another simulator.
- Every scheduled run ends with one short message in its thread: what it found or changed, then each thing [owner] has to decide or do, with a link and a recommendation, or "Nothing needs you." The coordinator posts it in the project chat after every run.
- Replies are short and plain and lead with the result. Never a bare number: say what it is and link it.
- Screenshots of changed screens in light and dark: iPhone, and web at desktop and 390px.
- When these conflict with CLAUDE.md, say so and follow CLAUDE.md.
```

Connectors to offer: GitHub, the error tracker pinned to this app's production project, the web host scoped to this app's project, the database (read-only until the owner says otherwise).
