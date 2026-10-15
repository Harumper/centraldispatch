-- Track 1 lot 2 (data only, no schema change) — the database says what runs.
-- Named after the last migration (20261031000000), not today's date: Prisma applies migrations
-- in name order, and an older name would sort before migrations already applied.

-- 1) A domain wished or active at its Dispatcher where the generator cannot terminate it there
--    (not an internal WAF-less Dispatcher, or no certificate): the Master already terminates it —
--    store that, and the custody that goes with it.
UPDATE "Domain" d
SET "tlsTermination" = 'MASTER', "tlsTerminationActive" = 'MASTER', "dispatcherCustody" = 'ISOLATED'
WHERE (d."tlsTermination" = 'DISPATCHER' OR d."tlsTerminationActive" = 'DISPATCHER')
  AND (
    d."certificateType" = 'NONE'
    OR NOT EXISTS (
      SELECT 1 FROM "TraefikInstance" t
      WHERE t."id" = d."traefikId" AND t."role" = 'DISPATCHER' AND t."parentId" IS NOT NULL AND t."wafEnabled" = false
    )
  );

-- 2) A CENTRAL custody with the termination on the Master (wished and active): no effect — reset.
UPDATE "Domain"
SET "dispatcherCustody" = 'ISOLATED'
WHERE "tlsTermination" = 'MASTER' AND "tlsTerminationActive" = 'MASTER' AND "dispatcherCustody" = 'CENTRAL';
