-- VPN module L3: a backend may live on an enrolled machine outside the local network.
-- AlterTable
ALTER TABLE "Backend" ADD COLUMN     "meshNodeId" TEXT;

-- CreateIndex
CREATE INDEX "Backend_meshNodeId_idx" ON "Backend"("meshNodeId");

-- AddForeignKey
ALTER TABLE "Backend" ADD CONSTRAINT "Backend_meshNodeId_fkey" FOREIGN KEY ("meshNodeId") REFERENCES "mesh_nodes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

