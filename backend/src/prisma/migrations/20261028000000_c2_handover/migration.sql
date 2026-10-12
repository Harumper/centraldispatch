-- Lot C2 (core) — the TLS termination actually in effect: the handover (dispatcherTls/handover.ts)
-- moves it only once the new terminator holds the certificate.

-- AlterTable
ALTER TABLE "Domain" ADD COLUMN "tlsTerminationActive" "TlsTermination" NOT NULL DEFAULT 'MASTER';
-- A domain already terminating at its Dispatcher stays so (no handover to replay).
UPDATE "Domain" SET "tlsTerminationActive" = "tlsTermination";
