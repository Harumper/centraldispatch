-- VPN module L2: machines outside the local network + persistent revocation blocklist.
-- CreateEnum
CREATE TYPE "MeshNodeStatus" AS ENUM ('PENDING', 'ACTIVE', 'REVOKED');

-- AlterTable
ALTER TABLE "vpn_settings" ADD COLUMN     "blocklist" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "mesh_nodes" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "meshIp" TEXT NOT NULL,
    "status" "MeshNodeStatus" NOT NULL DEFAULT 'PENDING',
    "certFingerprint" TEXT NOT NULL,
    "certExpiresAt" TIMESTAMP(3) NOT NULL,
    "platform" TEXT NOT NULL DEFAULT 'linux',
    "lastSeenAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mesh_nodes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "mesh_nodes_name_key" ON "mesh_nodes"("name");

-- CreateIndex
CREATE UNIQUE INDEX "mesh_nodes_meshIp_key" ON "mesh_nodes"("meshIp");

-- CreateIndex
CREATE UNIQUE INDEX "mesh_nodes_certFingerprint_key" ON "mesh_nodes"("certFingerprint");

-- CreateIndex
CREATE INDEX "mesh_nodes_status_idx" ON "mesh_nodes"("status");

