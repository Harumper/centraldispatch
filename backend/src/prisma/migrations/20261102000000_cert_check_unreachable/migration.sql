-- Track 1 lot 3 — an unreachable host is not a certificate problem: its own sweep status.
-- Named after the previous migration (20261101000000) so Prisma applies it last.
-- Existing ERROR rows are reclassified by the next sweep (a new enum value cannot be used in the
-- transaction that adds it).
ALTER TYPE "CertCheckStatus" ADD VALUE 'UNREACHABLE';
