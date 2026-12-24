#!/bin/sh
# Brings back a backup. `deploy/stack restore` runs the two steps, with the API
# stopped and the migrations between them.
#
#   restore data [run]   the database and the photos of a run, the newest by default
#   restore erasures     erases again what was erased after that run
set -eu

NOTES=/data/backups/.restore-erasures.jsonl
restic() { command restic --retry-lock 15m "$@"; }
database() { psql -X -q -v ON_ERROR_STOP=1 -d postgres "$@"; }

identifiers() { grep -o '"short_id":"[0-9a-f]*"' | cut -d '"' -f 4; }

# The newest snapshot of a path, of a given run if one is named.
snapshot() {
  # Not piped: a repository that cannot be read must stop everything.
  list=$(restic snapshots --host huellas --path "$1" ${2:+--tag "$2"} --latest 1 --json)
  printf '%s\n' "$list" | identifiers | tail -n 1
}

case ${1:-} in
  data)
    dump=$(snapshot /huellas.dump "${2:-}")
    photos=$(snapshot "$PHOTO_DIR" "${2:-}")
    if [ -z "$dump" ] || [ -z "$photos" ]; then
      echo "There is no complete backup${2:+ of $2}." >&2
      exit 1
    fi

    # The notes of this database, if it is still there, and the newest copy of those
    # of every database that used the repository: all of them are applied.
    : >"$NOTES"
    psql -X -At -c 'SELECT row_to_json(e) FROM erasure_log e ORDER BY seq' >>"$NOTES" 2>/dev/null ||
      echo 'The current database has no notes to take: using the last copy.'
    copies=$(restic snapshots --host huellas --path /tmp/erasures.jsonl \
      --group-by tags --latest 1 --json)
    for copy in $(printf '%s\n' "$copies" | identifiers); do
      restic dump "$copy" /tmp/erasures.jsonl >>"$NOTES"
    done
    echo "Restoring the backup $dump."

    database -c 'DROP DATABASE IF EXISTS huellas WITH (FORCE)' \
      -c 'CREATE DATABASE huellas TEMPLATE template0'
    # The role is of the server, not of the database, and the dump grants it things.
    database -c "DO \$\$ BEGIN
      IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'huellas_app') THEN
        CREATE ROLE huellas_app LOGIN;
      END IF;
    END \$\$"
    restic dump "$dump" /huellas.dump | pg_restore --exit-on-error --dbname huellas
    restic restore "$photos:$PHOTO_DIR" --target "$PHOTO_DIR" --delete
    ;;
  erasures)
    # One note a line. Backslashes would be read by COPY, so they are doubled.
    {
      echo 'SET client_min_messages = warning;'
      echo 'BEGIN;'
      echo 'CREATE TEMPORARY TABLE notes (note jsonb) ON COMMIT DROP;'
      echo 'COPY notes FROM STDIN;'
      sed 's/\\/\\\\/g' "$NOTES"
      echo '\.'
      echo "SELECT 'NOT ERASED: ' || failed_table || ' ' || failed_id || ' ' || problem
        FROM replay_erasures((
          SELECT coalesce(jsonb_agg(DISTINCT note), '[]') FROM notes));"
      echo 'COMMIT;'
    } | psql -X -At -q -v ON_ERROR_STOP=1 >/tmp/failed
    if [ -s /tmp/failed ]; then
      cat /tmp/failed >&2
      echo 'Some erasures could not be repeated: see above before opening the service.' >&2
      exit 1
    fi
    echo "Erasures repeated: $(wc -l <"$NOTES") notes read."
    rm "$NOTES"

    # The files of the photos just erased go now, not when the API next cleans up.
    psql -X -At -v ON_ERROR_STOP=1 -c 'SELECT DISTINCT storage_key FROM photos' >/tmp/keys
    find "$PHOTO_DIR" -mindepth 2 -maxdepth 2 -type d -path "$PHOTO_DIR/??/*" |
      while read -r folder; do
        grep -qxF "${folder##*/}" /tmp/keys || rm -r "$folder"
      done
    ;;
  *)
    echo 'usage: restore data [run] | restore erasures' >&2
    exit 64
    ;;
esac
