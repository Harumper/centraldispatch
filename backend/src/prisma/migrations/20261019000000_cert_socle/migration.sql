-- Certificate socle (docs/design/ha-certs.md, lot 1): CD issues, stores (key encrypted when
-- CENTRAL) and renews certificates. Nothing reads these tables on the Master's path yet.
-- CreateEnum
CREATE TYPE "CertCustody" AS ENUM ('ISOLATED', 'CENTRAL');

-- CreateEnum
CREATE TYPE "CertChallenge" AS ENUM ('DNS01', 'HTTP01');

-- AlterTable
ALTER TABLE "AcmeChallengeRecord" ADD COLUMN     "credentialId" TEXT,
ADD COLUMN     "fqdn" TEXT;

-- CreateTable
CREATE TABLE "IssuedCertificate" (
    "id" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "names" TEXT[],
    "directory" TEXT NOT NULL,
    "challenge" "CertChallenge" NOT NULL DEFAULT 'DNS01',
    "custody" "CertCustody" NOT NULL DEFAULT 'ISOLATED',
    "certPem" TEXT NOT NULL,
    "keyEnc" TEXT,
    "fingerprint" TEXT NOT NULL,
    "notBefore" TIMESTAMP(3) NOT NULL,
    "notAfter" TIMESTAMP(3) NOT NULL,
    "consumerId" TEXT,
    "renewFailures" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IssuedCertificate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CertIssuanceLog" (
    "id" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "baseDomain" TEXT NOT NULL,
    "directory" TEXT NOT NULL,
    "consumerId" TEXT,
    "ok" BOOLEAN NOT NULL DEFAULT false,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CertIssuanceLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AcmeHttpChallenge" (
    "token" TEXT NOT NULL,
    "keyAuthorization" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AcmeHttpChallenge_pkey" PRIMARY KEY ("token")
);

-- CreateIndex
CREATE INDEX "IssuedCertificate_notAfter_idx" ON "IssuedCertificate"("notAfter");

-- CreateIndex
CREATE INDEX "IssuedCertificate_consumerId_idx" ON "IssuedCertificate"("consumerId");

-- CreateIndex
CREATE UNIQUE INDEX "IssuedCertificate_nameKey_directory_key" ON "IssuedCertificate"("nameKey", "directory");

-- CreateIndex
CREATE INDEX "CertIssuanceLog_baseDomain_createdAt_idx" ON "CertIssuanceLog"("baseDomain", "createdAt");

-- CreateIndex
CREATE INDEX "CertIssuanceLog_nameKey_createdAt_idx" ON "CertIssuanceLog"("nameKey", "createdAt");

-- CreateIndex
CREATE INDEX "CertIssuanceLog_consumerId_createdAt_idx" ON "CertIssuanceLog"("consumerId", "createdAt");

-- CreateIndex
CREATE INDEX "AcmeHttpChallenge_expiresAt_idx" ON "AcmeHttpChallenge"("expiresAt");
