#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-or-later
set -e

# Containment lot D3 — the API runs as 2000:2000 (Traefik's uid), never as root. This entrypoint alone starts as root:
# it hands the API's volumes over (files still owned by root, written when the API ran as root — nothing else: acme.json,
# already 2000, and files owned by another uid are never touched), then re-executes itself as 2000 with su-exec.
APP_UID=2000
APP_GID=2000
if [ "$(id -u)" = "0" ]; then
  for dir in /app/traefik-instances /app/certs /app/vpn /run/vpn-enroll /app/data; do
    [ -d "$dir" ] || continue
    chown "$APP_UID:$APP_GID" "$dir" # the mount root itself (setup.sh creates certs/ as whoever runs it), never recursively
    find "$dir" -xdev -user 0 -exec chown "$APP_UID:$APP_GID" {} +
  done
  # Backups (F3): the snapshots' host directory — its OWNER only: the group (cd-backups, set by setup.sh) and the setgid
  # bit are kept, so every archive inherits that group; 2750 re-asserted: never readable by the host's other users.
  if [ -d /app/backups ]; then
    chown "$APP_UID" /app/backups && chmod 2750 /app/backups
    find /app/backups -xdev -user 0 -exec chown "$APP_UID" {} +
  fi
  # Master HA: an edge's run/ was handed to haproxy (uid 99) while the API was root; it is now the API's own 0770
  # directory, the edge running in the API's group (its admin socket 0660) — see ee/masterHa/edge.ts.
  for run in /app/traefik-instances/*-edge/run; do
    [ -d "$run" ] && chown "$APP_UID:$APP_GID" "$run" && chmod 0770 "$run"
  done
  exec su-exec "$APP_UID:$APP_GID" "$0" "$@"
fi

# Versioned, non-destructive migrations: applies pending migrations only, never drops
# data at boot (db push --accept-data-loss used to). For a database created before the
# baseline migration existed, run the one-time switch first — see docs/database-migrations.md
# (backup, then `prisma migrate resolve --applied 20261004000000_baseline`).
echo "Applying database migrations..."
npx prisma migrate deploy

echo "Starting application..."
exec node dist/index.js
