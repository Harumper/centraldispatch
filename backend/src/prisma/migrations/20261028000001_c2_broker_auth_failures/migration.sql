-- Lot C2 (Pro, ee/delegation) — the last refused call of a known cert-broker consumer (a wrong secret:
-- a rotated identity; or a revoked one), for status and audit.

-- AlterTable
ALTER TABLE "CertConsumer" ADD COLUMN "lastAuthFailureAt" TIMESTAMP(3),
ADD COLUMN "lastAuthFailure" TEXT;
