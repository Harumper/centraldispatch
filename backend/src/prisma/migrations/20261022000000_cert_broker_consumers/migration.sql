-- Lot 4 (ee/delegation, Pro): consumers of the DNS-01 broker and their domain perimeter; the challenge
-- registry learns whose brokered TXT a row is. Inert for a core install (empty tables, null column).
-- AlterTable
ALTER TABLE "AcmeChallengeRecord" ADD COLUMN     "consumerId" TEXT;

-- CreateTable
CREATE TABLE "CertConsumer" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "custody" "CertCustody" NOT NULL DEFAULT 'ISOLATED',
    "revokedAt" TIMESTAMP(3),
    "lastUsedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CertConsumer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CertConsumerDomain" (
    "consumerId" TEXT NOT NULL,
    "domainId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CertConsumerDomain_pkey" PRIMARY KEY ("consumerId","domainId")
);

-- CreateIndex
CREATE INDEX "AcmeChallengeRecord_consumerId_idx" ON "AcmeChallengeRecord"("consumerId");

-- CreateIndex
CREATE UNIQUE INDEX "CertConsumer_name_key" ON "CertConsumer"("name");

-- CreateIndex
CREATE INDEX "CertConsumerDomain_domainId_idx" ON "CertConsumerDomain"("domainId");

-- AddForeignKey
ALTER TABLE "CertConsumerDomain" ADD CONSTRAINT "CertConsumerDomain_consumerId_fkey" FOREIGN KEY ("consumerId") REFERENCES "CertConsumer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CertConsumerDomain" ADD CONSTRAINT "CertConsumerDomain_domainId_fkey" FOREIGN KEY ("domainId") REFERENCES "Domain"("id") ON DELETE CASCADE ON UPDATE CASCADE;
