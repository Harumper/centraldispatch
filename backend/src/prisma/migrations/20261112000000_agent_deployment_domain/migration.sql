-- Lot T2 — the reliable link between a domain and the agent deployment serving it: `agent_deployments.domainId`,
-- ONE deployment per domain (unique), FK to "Domain" (deleting a domain removes its attachment, never the agent
-- identity). Nullable for now: lot T3 sets it on every write and reads coverage through it, then makes it NOT NULL.
-- Backfill with lot T1's ownership rule (services/certSocle/domainOwnership.ts): a name belongs to its MOST SPECIFIC
-- domain (a wildcard counts as its base); a deployment gets the domain when all its owned names share it. Left NULL
-- (never guessed): a deployment spread over several domains, or one of several deployments on the same domain.
-- Replayable (IF NOT EXISTS, only NULL rows backfilled). Pro table: declared in tests/migrations-ee-inert.test.ts.
-- Named after 20261111000000_agents_central_only.

-- AlterTable
ALTER TABLE "agent_deployments" ADD COLUMN IF NOT EXISTS "domainId" TEXT;

-- UpdateData
WITH "owned" AS (
  SELECT d."id" AS "dep", (
    SELECT dm."id" FROM "Domain" dm, LATERAL (SELECT regexp_replace(lower(btrim(dm."name")), '\.$', '') AS "dn") x
    WHERE b."base" = x."dn" OR right(b."base", length(x."dn") + 1) = '.' || x."dn"
    ORDER BY length(x."dn") DESC LIMIT 1
  ) AS "dom"
  FROM "agent_deployments" d, LATERAL unnest(d."names") AS n("raw"),
    LATERAL (SELECT regexp_replace(regexp_replace(lower(btrim(n."raw")), '\.$', ''), '^\*\.', '') AS "base") b
), "single" AS (
  SELECT "dep", min("dom") AS "dom" FROM "owned" GROUP BY "dep" HAVING count(DISTINCT "dom") = 1
), "alone" AS (
  SELECT s."dep", s."dom" FROM "single" s WHERE NOT EXISTS (SELECT 1 FROM "single" o WHERE o."dom" = s."dom" AND o."dep" <> s."dep")
)
UPDATE "agent_deployments" a SET "domainId" = al."dom" FROM "alone" al WHERE a."id" = al."dep" AND a."domainId" IS NULL;

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "agent_deployments_domainId_key" ON "agent_deployments"("domainId");

-- AddForeignKey
ALTER TABLE "agent_deployments" DROP CONSTRAINT IF EXISTS "agent_deployments_domainId_fkey";
ALTER TABLE "agent_deployments" ADD CONSTRAINT "agent_deployments_domainId_fkey" FOREIGN KEY ("domainId") REFERENCES "Domain"("id") ON DELETE CASCADE ON UPDATE CASCADE;
