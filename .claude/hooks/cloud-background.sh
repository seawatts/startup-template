#!/bin/bash
# Started in the background by session-start.sh in a cloud container: start
# a throwaway PostgreSQL on port 54322 (installing it if the image has none),
# make the app's roles and migrate with `bun db:local`, and fetch the full git
# history for the pre-push secret scan. In /var/tmp/template-cloud it writes
# db-up once PostgreSQL accepts connections, then ready or failed.
set -euo pipefail

root="$1"
state=/var/tmp/template-cloud
exec 9>"$state/lock"
flock 9

trap 'touch "$state/failed"; echo "cloud setup failed" >&2' ERR

(
  if [ "$(git -C "$root" rev-parse --is-shallow-repository)" = "true" ]; then
    git -C "$root" fetch --unshallow --quiet origin || echo "git unshallow failed" >&2
  fi
) &

pg_bin="$(ls -d /usr/lib/postgresql/{17,16}/bin 2>/dev/null | head -1 || true)"
if [ -z "$pg_bin" ]; then
  apt-get update -qq
  DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends postgresql >&2
  pg_bin="$(ls -d /usr/lib/postgresql/*/bin | sort -V | tail -1)"
fi
pg_home=/var/lib/postgresql/template
password=template-local-only

if [ ! -f "$pg_home/data/PG_VERSION" ]; then
  install -d -o postgres -g postgres "$pg_home"
  echo "$password" >"$pg_home/pwfile"
  chown postgres:postgres "$pg_home/pwfile"
  su postgres -c "$pg_bin/initdb -D $pg_home/data -U postgres --pwfile=$pg_home/pwfile --auth-host=scram-sha-256 --auth-local=peer" >/dev/null
  rm -f "$pg_home/pwfile"
fi
# Throwaway data in a container that is reclaimed: speed over durability.
# Close the lock descriptor for the server, or it holds the lock for life.
pg_options='-p 54322 -k /tmp -c listen_addresses=127.0.0.1 -c fsync=off -c synchronous_commit=off -c full_page_writes=off -c max_connections=200'
if ! su postgres -c "$pg_bin/pg_ctl -D $pg_home/data status" >/dev/null 2>&1; then
  su postgres -c "$pg_bin/pg_ctl -D $pg_home/data -w -l $pg_home/log -o '$pg_options' start" 9>&-
fi
touch "$state/db-up"

cd "$root"
export PATH="/opt/bun-pinned/bin:$PATH" CI=1 NO_PROXY="localhost,127.0.0.1"
bun db:local --admin "postgres://postgres:$password@127.0.0.1:54322/postgres" \
  --database template_dev

wait
touch "$state/ready"
echo "cloud setup ready"
