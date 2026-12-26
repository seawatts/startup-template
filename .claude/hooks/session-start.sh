#!/bin/bash
# Claude Code on the web: prepare a cloud container the way every thread
# would by hand, so a session can push, run the checks and take browser
# captures without a setup detour. Only what every command needs runs here;
# PostgreSQL and the git history come in the background
# (cloud-background.sh) so the session starts quickly. Local machines skip
# this file (docs/agents/local.md).
set -euo pipefail

if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ]; then
  exit 0
fi

root="${CLAUDE_PROJECT_DIR:-$(cd "$(dirname "$0")/../.." && pwd)}"
state=/var/tmp/template-cloud
mkdir -p "$state"
cd "$root"

# One Bun builds, tests and serves (scripts/test/bun-version.test.ts). The
# image's Bun is often a patch ahead, so install the pin beside it.
bun_pinned="$(sed -n 's/.*"packageManager": "bun@\([^"]*\)".*/\1/p' package.json)"
bun_home=/opt/bun-pinned
if [ "$("$bun_home/bin/bun" --version 2>/dev/null)" != "$bun_pinned" ]; then
  npm install --global --no-audit --no-fund --prefix "$bun_home" \
    "bun@$bun_pinned" >&2
fi
export PATH="$bun_home/bin:$PATH"

bun install --frozen-lockfile >&2

# Secrets set as cloud environment variables reach every shell. Unset them
# for every command and name them (never their values), so the session tells
# the user to remove and rotate them (docs/agents/secrets.md).
leaked="$("$root/scripts/session-env-secrets.sh" | paste -sd, - || true)"

if [ -n "${CLAUDE_ENV_FILE:-}" ]; then
  {
    echo "export PATH=\"$bun_home/bin:\$PATH\""
    # Env validation is skipped only with CI set; local fetches skip the proxy.
    echo 'export CI=1 NO_PROXY="localhost,127.0.0.1${NO_PROXY:+,$NO_PROXY}"'
    # The database URLs `bun db:local` writes once PostgreSQL is up.
    echo "[ -f \"$root/.env.database.local\" ] && . \"$root/.env.database.local\""
    [ -z "$leaked" ] || echo "unset ${leaked//,/ }"
  } >>"$CLAUDE_ENV_FILE"
fi

leaked_note=""
if [ -n "$leaked" ]; then
  leaked_note="- SECRETS IN THE ENVIRONMENT: $leaked are set as cloud environment variables. They are unset for every command here; never use, print or copy them. Tell the user in your first reply to rotate them, delete them from the environment's variables and keep them only where the app runs (sc secret set)."$'\n'
fi

rm -f "$state/db-up" "$state/ready" "$state/failed"
nohup setsid "$root/.claude/hooks/cloud-background.sh" "$root" \
  >"$state/setup.log" 2>&1 </dev/null &

# Stdout becomes session context.
cat <<NOTE
Cloud session setup (.claude/hooks/session-start.sh):
- Bun $bun_pinned (the pin) is first on PATH; CI=1 and NO_PROXY are set for every command, and .env.database.local is loaded once it exists.
- PostgreSQL on 127.0.0.1:54322 and bun db:local run in the background. Before a database test, a browser test or bun premerge, wait: until [ -e $state/ready ] || [ -e $state/failed ]; do sleep 5; done; tail -5 $state/setup.log
${leaked_note}- git history is being unshallowed in the background for the pre-push secret scan.
- Browser tests run against a running app (docs/agents/tests.md); Playwright's Chromium is already installed, never run playwright install.
- Commit subjects are conventional (feat(api): ...); commitlint rejects plain sentences.
NOTE
