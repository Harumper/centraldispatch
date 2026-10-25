-- P1 v2 — backend access by grant: a scoped OPERATOR only sees and uses the backends granted to it (its target
-- perimeter), each with a mode (FULL / PORT_SCOPED / LOCKED); creating a NEW backend host is a per-operator flag
-- (off = admin-only). Named after 20261109000000_waf_suspended so Prisma applies it last.

-- CreateEnum
CREATE TYPE "BackendAccessMode" AS ENUM ('FULL', 'PORT_SCOPED', 'LOCKED');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "canCreateBackends" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "backend_access_grants" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "backendId" TEXT NOT NULL,
    "mode" "BackendAccessMode" NOT NULL DEFAULT 'LOCKED',
    "portStart" INTEGER,
    "portEnd" INTEGER,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "backend_access_grants_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "backend_access_grants_backendId_idx" ON "backend_access_grants"("backendId");

-- CreateIndex
CREATE UNIQUE INDEX "backend_access_grants_userId_backendId_key" ON "backend_access_grants"("userId", "backendId");

-- AddForeignKey
ALTER TABLE "backend_access_grants" ADD CONSTRAINT "backend_access_grants_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "backend_access_grants" ADD CONSTRAINT "backend_access_grants_backendId_fkey" FOREIGN KEY ("backendId") REFERENCES "Backend"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- PREFILL (zero regression) — every backend a SCOPABLE account sees TODAY through utils/scope.ts becomes a FULL grant of
-- that account, so no current access is cut. Scopable = role neither ADMIN nor CLIENT with at least one granted container
-- (its effective role may come from Keycloak: a superset, harmless — a grant only matters to an effective OPERATOR).
-- Today's rule, mirrored exactly (scopeWhere.backend with ownerId): a backend all of whose services are in the perimeter
-- (and at least one), or one without any service that the account created; a service is in the perimeter when all its
-- routes are on granted containers (and at least one), or has no route and was created by the account. Shared backends
-- (invisible today) get nothing. tests/ee/backend-grants-prefill.test.ts runs THIS statement against the app's rule.
WITH scopable AS (
  SELECT u.id FROM "User" u
  WHERE u.role NOT IN ('ADMIN', 'CLIENT') AND EXISTS (SELECT 1 FROM "user_instance_grants" g WHERE g."userId" = u.id)
), service_in AS (
  SELECT u.id AS uid, s.id AS sid FROM scopable u CROSS JOIN "Service" s
  WHERE (EXISTS (SELECT 1 FROM "Route" r WHERE r."serviceId" = s.id)
         AND NOT EXISTS (SELECT 1 FROM "Route" r JOIN "Domain" d ON d.id = r."domainId"
                         WHERE r."serviceId" = s.id
                           AND (d."traefikId" IS NULL
                                OR d."traefikId" NOT IN (SELECT g."traefikId" FROM "user_instance_grants" g WHERE g."userId" = u.id))))
     OR (NOT EXISTS (SELECT 1 FROM "Route" r WHERE r."serviceId" = s.id) AND s."createdById" = u.id)
)
INSERT INTO "backend_access_grants" ("id", "userId", "backendId", "mode", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, u.id, b.id, 'FULL', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM scopable u CROSS JOIN "Backend" b
WHERE (EXISTS (SELECT 1 FROM "ServiceBackend" sb WHERE sb."backendId" = b.id)
       AND NOT EXISTS (SELECT 1 FROM "ServiceBackend" sb
                       WHERE sb."backendId" = b.id
                         AND NOT EXISTS (SELECT 1 FROM service_in si WHERE si.uid = u.id AND si.sid = sb."serviceId")))
   OR (NOT EXISTS (SELECT 1 FROM "ServiceBackend" sb WHERE sb."backendId" = b.id) AND b."createdById" = u.id);
