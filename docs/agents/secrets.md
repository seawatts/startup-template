# Secrets

Each key lives in the one place that uses it. There is no store of all keys, and nothing here fetches one: building, testing and running the app on this machine need none.

| Key | Where it lives | Who puts it there |
| --- | --- | --- |
| Database, sign-in, sessions, crons, events | Seacloud makes them and gives them to the app | Nobody |
| Stripe, email, AI | Seacloud, for this app alone | The owner, once: `printf %s "$VALUE" \| sc secret set STRIPE_SECRET_KEY` |
| App Store Connect, for TestFlight | The login keychain of the Mac that builds | The owner, once per Mac: `scripts/apple-key.sh` (the `ios` part of the project-setup skill) |
| npm, for the SDK and the CLI | GitHub's repository secrets | The owner, once |

- Without a key only the call that uses it fails ([hosting.md](hosting.md#what-a-server-needs)).
- `sc secret list` shows names, and nothing gives a value back. A new value counts from the next deploy.
- `sc secret set` reads the value from standard input. Never put a value in a command's arguments, which every program on the machine can read, or in a chat: a value passed through a Claude connector is part of the conversation.

## While building

- Local work uses the database of `bun db:local`, made-up values and a mock model. A test that needs a real key is the wrong test.
- A provider's test key, if a change can't be proven without one, goes to the one command that needs it and nowhere else. Never a live key.
- A cloud session that has to reach a service uses the Claude environment's credentials, which the proxy adds on the way out: the session can use the key and never sees it.

## Where they never go

- A cloud agent environment's variables. They reach every command of every session, so a test run, seed or dev server can write to production by accident, and any output or log can leak them.
- Setup scripts, session hooks or any file a shell sources at start.
- `.env` files committed to the repository, agent memory, chat, pull requests or issue comments.

## Rules

- Never print a value. Name the key instead.
- Production writes, sends, DNS and billing changes wait for the owner's explicit go, each time.
- A session that finds secret-looking variables in its environment does not use them, and tells the owner which keys are exposed so they can be rotated at the provider and removed from the environment.
- The pre-push hook scans the commits being pushed with gitleaks, pinned and checked by its SHA-256 (`scripts/checks/core.ts`).
