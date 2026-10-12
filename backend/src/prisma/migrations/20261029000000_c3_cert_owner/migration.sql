-- Lot C3 (core) — a certificate belongs to its holder: CD's own edge ("") or one consumer. The owner is
-- part of the unique key, so a consumer's CENTRAL certificate for names CD also serves is a row of its
-- own — never shared with the Master's, nor with another consumer's.

-- AlterTable
ALTER TABLE "IssuedCertificate" ADD COLUMN "owner" TEXT NOT NULL DEFAULT '';
UPDATE "IssuedCertificate" SET "owner" = COALESCE("consumerId", '');

-- DropIndex
DROP INDEX "IssuedCertificate_nameKey_directory_key";

-- CreateIndex
CREATE UNIQUE INDEX "IssuedCertificate_nameKey_directory_owner_key" ON "IssuedCertificate"("nameKey", "directory", "owner");
