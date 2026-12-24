#!/bin/sh
# Backs up the database and the photos into an encrypted restic repository.
#
#   backup          everything
#   backup journal  only the notes of what was erased, when they changed
set -eu

# Nothing older than 35 days may remain: with a backup a day, keeping 34 does it.
KEEP=34d
# Also named by the restore script.
JOURNAL=/tmp/erasures.jsonl
# A scheduled run and a manual one wait for each other.
restic() { command restic --retry-lock 15m "$@"; }

restic cat config >/dev/null 2>&1 || restic init

journal() {
  # The notes live in the database, so they have to be copied out of it: a restore
  # applies the newest copy over an older database. They hold no personal values.
  psql -X -At -v ON_ERROR_STOP=1 \
    -c 'SELECT row_to_json(e) FROM erasure_log e ORDER BY seq' >"$JOURNAL"
  # Which database wrote them. A new and empty one, sharing the repository, must not
  # hide the notes of the one before: a restore takes the newest copy of each.
  database=db-$(psql -X -At -v ON_ERROR_STOP=1 \
    -c 'SELECT system_identifier FROM pg_control_system()')
  sum="$database $(sha256sum <"$JOURNAL")"
  if [ "$sum" != "$(cat /data/backups/.journal-sum 2>/dev/null)" ]; then
    restic backup --host huellas --tag "$database" "$JOURNAL"
    echo "$sum" >/data/backups/.journal-sum
  fi
  rm "$JOURNAL"
}

case ${1:-all} in
  journal)
    journal
    ;;
  all)
    # One tag ties the three parts of a run together, to restore them as a set.
    run=run-$(date -u +%Y%m%dT%H%M%SZ)
    restic backup --host huellas --tag "$run" --stdin-filename huellas.dump \
      --stdin-from-command -- pg_dump --format=custom --compress=0
    # After the database, so that every photo the dump names is already there.
    restic backup --host huellas --tag "$run" "$PHOTO_DIR"
    rm -f /data/backups/.journal-sum
    journal
    # Long after the oldest backup is gone, nobody needs a note.
    psql -X -q -v ON_ERROR_STOP=1 \
      -c "DELETE FROM erasure_log WHERE erased_at < now() - interval '40 days'"
    # Grouped by what was saved, not by run, and leaving nothing unused behind.
    restic forget --host huellas --group-by host,paths --keep-within "$KEEP" --prune --max-unused 0
    restic check
    touch /data/backups/.last-success
    echo "Backup $run done."
    ;;
  *)
    echo 'usage: backup [journal]' >&2
    exit 64
    ;;
esac
