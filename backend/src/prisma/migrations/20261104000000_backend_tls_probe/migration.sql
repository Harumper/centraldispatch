-- Track 2 brique 2 — last TLS probe of each service ↔ backend junction (facts measured by CD, point-in-time).
-- Named after 20261103000000 so Prisma applies it last. Additive, nullable: null = never probed.
ALTER TABLE "ServiceBackend"
  ADD COLUMN "tlsProbedAt" TIMESTAMP(3),
  ADD COLUMN "tlsProbeAttemptAt" TIMESTAMP(3),
  ADD COLUMN "tlsSpeaks" BOOLEAN,
  ADD COLUMN "tlsChainValid" BOOLEAN,
  ADD COLUMN "tlsAnswersClear" BOOLEAN,
  ADD COLUMN "tlsProbeName" TEXT,
  ADD COLUMN "tlsIssuer" TEXT,
  ADD COLUMN "tlsNotAfter" TIMESTAMP(3),
  ADD COLUMN "tlsVerifyError" TEXT,
  ADD COLUMN "tlsProbeError" TEXT;
