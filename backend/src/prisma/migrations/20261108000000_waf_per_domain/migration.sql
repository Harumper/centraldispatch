-- Track 2 brique 4 — the WAF becomes per domain. Named after 20261107000000 so Prisma applies it last.
-- New columns default to « off, detection, PL1 » (the CRS recommendation for a new WAF) ...
ALTER TABLE "Domain"
  ADD COLUMN "wafEnabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "wafMode" "WafMode" NOT NULL DEFAULT 'DETECT',
  ADD COLUMN "wafLevel" "WafLevel" NOT NULL DEFAULT 'LOW',
  ADD COLUMN "wafExclusions" JSONB NOT NULL DEFAULT '[]';

-- ... and every domain of a Dispatcher whose WAF is on inherits its Dispatcher's settings IDENTICALLY: no domain
-- gains or loses a WAF, nor changes mode / level / exclusions, by this migration. The Dispatcher's wafEnabled stays
-- (now derived: true iff one of its domains has the WAF on — the same set right after this statement, except a
-- WAF Dispatcher with no domain at all, which filtered nothing anyway; the next reconciliation of it clears it).
UPDATE "Domain" d
SET "wafEnabled" = true, "wafMode" = t."wafMode", "wafLevel" = t."wafLevel", "wafExclusions" = t."wafExclusions"
FROM "TraefikInstance" t
WHERE d."traefikId" = t."id" AND t."wafEnabled" = true AND t."role" = 'DISPATCHER';
