-- Master HA, one machine (lot 3): replicas behind the cd-edge L4 front. 1 replica = no HA (default).
-- AlterTable
ALTER TABLE "AppSettings" ADD COLUMN     "masterEdgeSubnet" TEXT,
ADD COLUMN     "masterReplicas" INTEGER NOT NULL DEFAULT 1;
