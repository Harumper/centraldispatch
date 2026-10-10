-- Lot 6 (Pro, ee/agent) — backend cert agents: their private X.509 CA and mTLS server certificate,
-- one-time registrations, the agent identity on the broker consumer, and the certificates they install.


-- CreateEnum
CREATE TYPE "AgentRegistrationStatus" AS ENUM ('PENDING', 'USED', 'EXPIRED', 'SUPERSEDED');

-- CreateEnum
CREATE TYPE "AgentReloadKind" AS ENUM ('NONE', 'DOCKER_SIGNAL', 'DOCKER_RESTART', 'SYSTEMD_RELOAD', 'SYSTEMD_RESTART', 'COMMAND');

-- AlterTable
ALTER TABLE "CertConsumer" ADD COLUMN     "agentCertExpiresAt" TIMESTAMP(3),
ADD COLUMN     "agentFingerprint" TEXT,
ADD COLUMN     "agentHost" TEXT,
ADD COLUMN     "agentVersion" TEXT,
ADD COLUMN     "backendId" TEXT;

-- CreateTable
CREATE TABLE "agent_pki" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "caCert" TEXT NOT NULL,
    "caKeyEnc" TEXT NOT NULL,
    "serverCert" TEXT NOT NULL,
    "serverKeyEnc" TEXT NOT NULL,
    "serverNames" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "agent_pki_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_registrations" (
    "id" TEXT NOT NULL,
    "consumerId" TEXT NOT NULL,
    "nonceHash" TEXT NOT NULL,
    "status" "AgentRegistrationStatus" NOT NULL DEFAULT 'PENDING',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agent_registrations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_deployments" (
    "id" TEXT NOT NULL,
    "consumerId" TEXT NOT NULL,
    "serviceId" TEXT,
    "names" TEXT[],
    "custody" "CertCustody" NOT NULL DEFAULT 'ISOLATED',
    "certPath" TEXT NOT NULL,
    "keyPath" TEXT NOT NULL,
    "reloadKind" "AgentReloadKind" NOT NULL DEFAULT 'NONE',
    "reloadTarget" TEXT,
    "reloadArgs" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "checkAddress" TEXT,
    "lastFingerprint" TEXT,
    "lastNotAfter" TIMESTAMP(3),
    "lastInstalledAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "agent_deployments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "agent_registrations_nonceHash_key" ON "agent_registrations"("nonceHash");

-- CreateIndex
CREATE INDEX "agent_registrations_consumerId_idx" ON "agent_registrations"("consumerId");

-- CreateIndex
CREATE INDEX "agent_deployments_consumerId_idx" ON "agent_deployments"("consumerId");

-- CreateIndex
CREATE INDEX "agent_deployments_serviceId_idx" ON "agent_deployments"("serviceId");

-- CreateIndex
CREATE UNIQUE INDEX "CertConsumer_backendId_key" ON "CertConsumer"("backendId");

-- CreateIndex
CREATE UNIQUE INDEX "CertConsumer_agentFingerprint_key" ON "CertConsumer"("agentFingerprint");

-- AddForeignKey
ALTER TABLE "CertConsumer" ADD CONSTRAINT "CertConsumer_backendId_fkey" FOREIGN KEY ("backendId") REFERENCES "Backend"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_registrations" ADD CONSTRAINT "agent_registrations_consumerId_fkey" FOREIGN KEY ("consumerId") REFERENCES "CertConsumer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_deployments" ADD CONSTRAINT "agent_deployments_consumerId_fkey" FOREIGN KEY ("consumerId") REFERENCES "CertConsumer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_deployments" ADD CONSTRAINT "agent_deployments_serviceId_fkey" FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE SET NULL ON UPDATE CASCADE;

