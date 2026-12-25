#!/bin/bash
# Production agent keys for Claude Code cloud sessions, fetched on request.
# They live in their own Infisical project (SEAWATTS_AGENTS_INFISICAL_PROJECT,
# prod, path /) and are never loaded into every shell, so a test run, seed or
# dev server can't reach production by accident. The identity's Token Auth
# token is an API credential on the cloud environment (Bearer, host
# app.infisical.com): the agent proxy swaps it in for the placeholder below, so
# no session ever sees it.
#
# Usage:
#   scripts/agent-secrets.sh names             key names only, never values
#   scripts/agent-secrets.sh run -- <command>  run one command with the keys set
#
# SEAWATTS_AGENTS_AUTH=local uses an existing `infisical login` on a laptop
# instead of the cloud proxy; neither mode falls back to the other.
set -euo pipefail

project="${SEAWATTS_AGENTS_INFISICAL_PROJECT:-}"
if [ -z "$project" ]; then
  echo "SEAWATTS_AGENTS_INFISICAL_PROJECT is not set on this cloud environment." >&2
  exit 1
fi
scope=(--projectId="$project" --env=prod --path=/)
case "${SEAWATTS_AGENTS_AUTH:-proxy}" in
proxy) scope+=(--token=proxy-injected) ;;
local)
  # Use the CLI's existing browser login, not a token inherited by every shell.
  unset INFISICAL_TOKEN
  if ! infisical login status --json >/dev/null 2>&1; then
    echo "agent-secrets: sign in locally with infisical login first." >&2
    exit 1
  fi
  ;;
*)
  echo "agent-secrets: SEAWATTS_AGENTS_AUTH must be proxy or local." >&2
  exit 2
  ;;
esac

case "${1:-}" in
names)
  infisical export "${scope[@]}" --format=dotenv-export 2>/dev/null |
    sed -n 's/^export \([A-Za-z0-9_]*\)=.*/\1/p' | paste -sd, -
  ;;
run)
  shift
  [ "${1:-}" = "--" ] && shift
  [ $# -gt 0 ] || {
    echo "usage: $0 run -- <command>" >&2
    exit 2
  }
  # One command (bash -c '...' is fine), never a shell, env or printenv that
  # would keep or print the keys.
  case "$(basename "$1")" in
  env | printenv | export)
    echo "agent-secrets: $1 would print the keys; run the command that needs them." >&2
    exit 2
    ;;
  bash | sh | zsh | dash | fish)
    if [ "${2:-}" != "-c" ]; then
      echo "agent-secrets: run one command (bash -c '...'), not an open shell." >&2
      exit 2
    fi
    ;;
  esac
  exec infisical run "${scope[@]}" --silent -- "$@"
  ;;
*)
  echo "usage: $0 names | run -- <command>" >&2
  exit 2
  ;;
esac
