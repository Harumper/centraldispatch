-- CreateEnum
CREATE TYPE "VpnPendingStatus" AS ENUM ('PENDING', 'USED', 'EXPIRED', 'SUPERSEDED');

-- CreateTable
CREATE TABLE "vpn_pending_enrollments" (
    "id" TEXT NOT NULL,
    "meshNodeId" TEXT NOT NULL,
    "pendingIp" TEXT,
    "nonceHash" TEXT NOT NULL,
    "throwawayFingerprint" TEXT NOT NULL,
    "status" "VpnPendingStatus" NOT NULL DEFAULT 'PENDING',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vpn_pending_enrollments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "vpn_pending_enrollments_pendingIp_key" ON "vpn_pending_enrollments"("pendingIp");

-- CreateIndex
CREATE UNIQUE INDEX "vpn_pending_enrollments_nonceHash_key" ON "vpn_pending_enrollments"("nonceHash");

-- CreateIndex
CREATE UNIQUE INDEX "vpn_pending_enrollments_throwawayFingerprint_key" ON "vpn_pending_enrollments"("throwawayFingerprint");

-- CreateIndex
CREATE INDEX "vpn_pending_enrollments_meshNodeId_idx" ON "vpn_pending_enrollments"("meshNodeId");

-- CreateIndex
CREATE INDEX "vpn_pending_enrollments_status_idx" ON "vpn_pending_enrollments"("status");

-- AddForeignKey
ALTER TABLE "vpn_pending_enrollments" ADD CONSTRAINT "vpn_pending_enrollments_meshNodeId_fkey" FOREIGN KEY ("meshNodeId") REFERENCES "mesh_nodes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

