#!/bin/sh
# A full backup a day at BACKUP_HOUR (UTC), at once when the last one is too old, and
# the notes of what was erased every quarter of an hour.
set -u

older_than() { [ -z "$(find /data/backups/.last-success -mmin "-$1" 2>/dev/null)" ]; }

while :; do
  due=no
  # More than 25 hours without one: the machine was off at its hour, or it failed.
  if older_than 1500; then due=yes; fi
  if [ "$(date -u +%-H)" = "${BACKUP_HOUR:-3}" ] && older_than 120; then due=yes; fi

  if [ "$due" = yes ]; then
    backup || echo 'The backup failed.' >&2
  else
    backup journal || echo 'The copy of the erasure notes failed.' >&2
  fi
  sleep 900 &
  wait
done
