-- CreateEnum
CREATE TYPE "VpnEnrollmentStatus" AS ENUM ('PENDING', 'USED');

-- AlterTable
ALTER TABLE "mesh_nodes" ALTER COLUMN "certFingerprint" DROP NOT NULL,
ALTER COLUMN "certExpiresAt" DROP NOT NULL;

-- CreateTable
CREATE TABLE "vpn_enrollment_sessions" (
    "id" TEXT NOT NULL,
    "meshNodeId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "baseUrl" TEXT NOT NULL,
    "status" "VpnEnrollmentStatus" NOT NULL DEFAULT 'PENDING',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vpn_enrollment_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "vpn_enrollment_sessions_tokenHash_key" ON "vpn_enrollment_sessions"("tokenHash");

-- CreateIndex
CREATE INDEX "vpn_enrollment_sessions_meshNodeId_idx" ON "vpn_enrollment_sessions"("meshNodeId");

-- AddForeignKey
ALTER TABLE "vpn_enrollment_sessions" ADD CONSTRAINT "vpn_enrollment_sessions_meshNodeId_fkey" FOREIGN KEY ("meshNodeId") REFERENCES "mesh_nodes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

