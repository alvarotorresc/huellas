# syntax=docker/dockerfile:1
# Makes and restores the backups. It starts from the image of the database, so that
# the dump tools are always those of the server.

FROM restic/restic:0.19.1@sha256:136600b6ff6843d61d355f7f71f460a166429f35de6fd11b568fece3c9a4d510 AS restic

FROM postgis/postgis:19-3.7@sha256:be7283bbe397ca1462e9706e9d667be18792332f9e14bac07f7562f7731a5201
COPY --from=restic /usr/bin/restic /usr/local/bin/restic
COPY --chmod=755 deploy/entrypoint.sh /usr/local/bin/entrypoint
COPY --chmod=755 deploy/backup/backup.sh /usr/local/bin/backup
COPY --chmod=755 deploy/backup/restore.sh /usr/local/bin/restore
COPY --chmod=755 deploy/backup/schedule.sh /usr/local/bin/schedule
ENV RESTIC_REPOSITORY=/data/backups/restic RESTIC_CACHE_DIR=/tmp/restic PHOTO_DIR=/data/photos \
  PGHOST=db PGUSER=huellas PGDATABASE=huellas
ENTRYPOINT ["entrypoint"]
CMD ["schedule"]
