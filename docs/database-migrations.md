# Database migrations

CentralDispatch uses **versioned Prisma migrations** in production. The API container
applies them at startup with `prisma migrate deploy` (see `backend/docker-entrypoint.sh`):
it only applies migrations that have not run yet and **never drops data on its own**.
Earlier versions ran `prisma db push --accept-data-loss` at boot, which could silently
erase a column's data after a schema change — that is gone.

The migration history lives in `backend/src/prisma/migrations/`. The first entry,
`20261004000000_baseline`, creates the full current schema on an empty database.

## Fresh install

Nothing to do. On first start, `migrate deploy` applies the baseline (and any later
migrations) to the empty database, and the app starts.

## Switching an EXISTING database (created by `db push`)

A database that predates the baseline already has the schema, but no migration history:
left alone, `migrate deploy` would try to replay the baseline onto existing tables and
fail. Do this **once**, before deploying the first image that contains migrations:

```bash
# 1. BACKUP first — non-negotiable.
docker exec traefik-manager-db pg_dump -U "$POSTGRES_USER" -Fc traefik_manager > backup-before-migrate.dump

# 2. Mark the baseline as already applied (records it WITHOUT running it).
docker exec traefik-manager-api npx prisma migrate resolve --applied 20261004000000_baseline

# 3. Deploy as usual. `migrate deploy` now skips the baseline and only applies
#    future migrations. (It also runs at every container start.)
docker exec traefik-manager-api npx prisma migrate deploy   # prints "No pending migrations"
```

If step 2 is forgotten, `migrate deploy` fails loudly on the existing tables (P3005 /
"already exists") — it does not destroy anything; run step 2 and start the container again.

## Changing the schema from now on

Every schema change ships as a committed migration:

```bash
# in dev, after editing backend/src/prisma/schema.prisma
cd backend
npx prisma migrate dev --name <what_changed>   # writes src/prisma/migrations/<ts>_<name>/
npx prisma generate
```

Commit the new migration folder together with the schema change. Production picks it up
at the next deployment through `migrate deploy`. A destructive change (dropping or
retyping a column) is now explicit, reviewable SQL in the migration — never an implicit
side effect of booting.

Day-to-day development may keep using `db push` against a dev database for quick
iteration, but the migration must exist before the change is merged.
