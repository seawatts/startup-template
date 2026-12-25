#!/bin/bash
# Names of secrets that reached a cloud session's environment, never values.
# Secrets belong in Infisical (scripts/agent-secrets.sh fetches production keys
# on request), never in the cloud environment's variables: with them in every
# shell, a test run, seed or dev server can write to production. The
# SessionStart hook unsets whatever this finds and tells the session.
#
# Usage: scripts/session-env-secrets.sh   prints one name per line
set -euo pipefail

# Set by Claude Code, the agent proxy or the session hook, not by us.
harness='^(GH_TOKEN|GITHUB_TOKEN|AWS_[A-Z_]+|CLOUDSDK_[A-Z_]+|CLAUDE_[A-Z_]+|ANTHROPIC_[A-Z_]+|CCR_[A-Z_]+|GIT_CONFIG_[A-Z0-9_]+|BUN_TLS_[A-Z_]+|SESSION_INGRESS_[A-Z_]+|MAX_THINKING_TOKENS)$'
secret_name='(SECRET|TOKEN|PASSWORD|PRIVATE|API_KEY|_KEY$|DATABASE_URL|POSTGRES_URL|_DSN$)'
secret_value='^(sk|rk)_(live|test)_|^whsec_|^re_[A-Za-z0-9]{8,}_|^(vercel_|vcp_)|^phx_|^(postgres|postgresql)://[^@]+@[^/]*[a-z]'

while IFS= read -r -d '' entry; do
  name="${entry%%=*}"
  value="${entry#*=}"
  [[ "$name" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || continue
  [[ "$name" =~ $harness ]] && continue
  [ -n "$value" ] || continue
  [[ "$value" =~ @(127\.0\.0\.1|localhost)[:/] ]] && continue
  if [[ "$name" =~ $secret_name || "$value" =~ $secret_value ]]; then
    echo "$name"
  fi
done < <(env -0)
