-- Lot C3 (Pro, ee/agent) — when an update was ordered: an order the agent never answers (it went down)
-- expires instead of staying « pending ».

-- AlterTable
ALTER TABLE "CertConsumer" ADD COLUMN "agentTargetAt" TIMESTAMP(3);
