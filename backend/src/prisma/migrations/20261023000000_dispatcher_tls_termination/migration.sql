-- Lot 5 (core) — per-domain TLS termination: MASTER (default, unchanged behaviour) or the
-- domain's DISPATCHER (the Master passes the TLS stream through by SNI).

-- CreateEnum
CREATE TYPE "TlsTermination" AS ENUM ('MASTER', 'DISPATCHER');

-- AlterTable
ALTER TABLE "Domain" ADD COLUMN     "dispatcherCustody" "CertCustody" NOT NULL DEFAULT 'ISOLATED',
ADD COLUMN     "tlsTermination" "TlsTermination" NOT NULL DEFAULT 'MASTER';
