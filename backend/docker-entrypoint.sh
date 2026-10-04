#!/bin/sh
set -e

# Versioned, non-destructive migrations: applies pending migrations only, never drops
# data at boot (db push --accept-data-loss used to). For a database created before the
# baseline migration existed, run the one-time switch first — see docs/database-migrations.md
# (backup, then `prisma migrate resolve --applied 20261004000000_baseline`).
echo "Applying database migrations..."
npx prisma migrate deploy

echo "Starting application..."
exec node dist/index.js
