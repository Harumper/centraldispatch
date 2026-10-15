-- Track 2 brique 2-bis — scheduled backend TLS probe (on by default) and the freshness of a probe result.
-- Named after 20261104000000 so Prisma applies it last. Additive, with defaults.
ALTER TABLE "AppSettings"
  ADD COLUMN "backendProbeEnabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "backendProbeFreshDays" INTEGER NOT NULL DEFAULT 7;
