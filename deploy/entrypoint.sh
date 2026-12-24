#!/bin/sh
# Secrets arrive as files. Each one named like a variable becomes that variable, for
# the process alone: it is not part of the configuration of the container.
set -eu

for file in /run/secrets/*; do
  name=${file##*/}
  case $name in
    *[!A-Z0-9_]*) continue ;;
  esac
  # An empty file is a secret this installation does not have.
  [ -s "$file" ] || continue
  export "$name=$(cat "$file")"
done

exec "$@"
