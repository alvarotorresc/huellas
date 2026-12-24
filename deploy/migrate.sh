#!/bin/sh
# Brings the schema up to date as the owner of the tables, and gives the role of the
# API its password, which the migrations leave unset.
set -eu

for password in "$DB_OWNER_PASSWORD" "$DB_APP_PASSWORD"; do
  # They go into an address and a statement: nothing that would need quoting.
  case $password in
    '' | *[!A-Za-z0-9_-]*)
      echo 'Database passwords may only have letters, digits, "-" and "_".' >&2
      exit 1
      ;;
  esac
done

export MIGRATION_DATABASE_URL="postgresql://huellas:$DB_OWNER_PASSWORD@db:5432/huellas"
prisma migrate deploy
printf "ALTER ROLE huellas_app PASSWORD '%s';\n" "$DB_APP_PASSWORD" | prisma db execute --stdin
