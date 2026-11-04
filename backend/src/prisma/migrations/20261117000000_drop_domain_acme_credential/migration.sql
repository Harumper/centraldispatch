-- Lot D3 — « direct issuance » removed: every domain issues through the hub credential (AppSettings, column
-- "ovhCredentialId", untouched). The per-domain "Domain"."acmeCredentialId" goes, with its index and foreign key.
-- Guard: it refuses to run while a domain still carries its own credential (it would silently move to the hub) — none
-- does (confirmed); the check is skipped when the column is already gone (replay). Core table, core migration.
-- Replayable (IF EXISTS). Named after 20261116000000_drop_route_tls_passthrough.

-- Guard
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'Domain' AND column_name = 'acmeCredentialId') THEN
    IF EXISTS (SELECT 1 FROM "Domain" WHERE "acmeCredentialId" IS NOT NULL) THEN
      RAISE EXCEPTION 'Domain.acmeCredentialId still set on a domain: switch it to hub delegation before this migration';
    END IF;
  END IF;
END $$;

-- DropForeignKey
ALTER TABLE "Domain" DROP CONSTRAINT IF EXISTS "Domain_acmeCredentialId_fkey";

-- DropIndex
DROP INDEX IF EXISTS "Domain_acmeCredentialId_idx";

-- AlterTable
ALTER TABLE "Domain" DROP COLUMN IF EXISTS "acmeCredentialId";
