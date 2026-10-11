-- Lot 6b (Pro, ee/agent) — client-certificate rotation overlap, the agent's platform and its update orders.


-- AlterTable
ALTER TABLE "CertConsumer" ADD COLUMN     "agentPlatform" TEXT,
ADD COLUMN     "agentPrevFingerprint" TEXT,
ADD COLUMN     "agentTargetVersion" TEXT,
ADD COLUMN     "agentUpdateError" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "CertConsumer_agentPrevFingerprint_key" ON "CertConsumer"("agentPrevFingerprint");

