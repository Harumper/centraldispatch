-- VPN module F1: the remote machine is folded into the backend — MeshNode becomes an
-- internal 1-1 detail of a remote backend (Backend.meshNodeId unique).
--
-- Defensive conversion (a no-op when no machine was enrolled, the expected case):
-- 1. a pending/active machine without a backend gets one (host = its VPN address), so no
--    enrolled machine disappears from the UI — a name collision gets a short id suffix;
INSERT INTO "Backend" ("id", "name", "host", "meshNodeId", "reachable", "lastError", "updatedAt")
SELECT gen_random_uuid()::text,
       CASE WHEN EXISTS (SELECT 1 FROM "Backend" b WHERE b."name" = m."name")
            THEN m."name" || '-' || left(m."id", 8) ELSE m."name" END,
       m."meshIp", m."id", m."status" = 'ACTIVE',
       CASE WHEN m."status" = 'ACTIVE' THEN NULL ELSE 'VPN: waiting for the machine to join' END,
       CURRENT_TIMESTAMP
FROM "mesh_nodes" m
WHERE m."status" IN ('PENDING', 'ACTIVE')
  AND NOT EXISTS (SELECT 1 FROM "Backend" b WHERE b."meshNodeId" = m."id")
  AND NOT EXISTS (SELECT 1 FROM "Backend" b WHERE b."host" = m."meshIp");

-- 2. a revoked machine without a backend is purged (its cert stays in vpn_settings.blocklist).
DELETE FROM "mesh_nodes" m
WHERE m."status" = 'REVOKED'
  AND NOT EXISTS (SELECT 1 FROM "Backend" b WHERE b."meshNodeId" = m."id");

-- DropIndex
DROP INDEX "Backend_meshNodeId_idx";

-- CreateIndex
CREATE UNIQUE INDEX "Backend_meshNodeId_key" ON "Backend"("meshNodeId");
