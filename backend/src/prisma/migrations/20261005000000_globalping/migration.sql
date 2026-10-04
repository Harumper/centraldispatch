-- G1 Globalping settings (regularized: these columns were first applied by a manual
-- db push without a versioned migration, which crashed migrate-deploy installs).
-- ADD COLUMN only — non destructive.

-- AlterTable
ALTER TABLE "AppSettings" ADD COLUMN     "globalpingEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "globalpingTarget" TEXT,
ADD COLUMN     "globalpingToken" TEXT;
