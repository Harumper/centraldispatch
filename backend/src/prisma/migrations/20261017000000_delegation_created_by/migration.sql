-- Delegation (scoped staff): who created a service / backend. A not-yet-attached one belongs to the
-- perimeter of its scoped creator only. Nullable and neutral for every other account.
-- AlterTable
ALTER TABLE "Service" ADD COLUMN     "createdById" TEXT;

-- AlterTable
ALTER TABLE "Backend" ADD COLUMN     "createdById" TEXT;

-- CreateIndex
CREATE INDEX "Service_createdById_idx" ON "Service"("createdById");

-- CreateIndex
CREATE INDEX "Backend_createdById_idx" ON "Backend"("createdById");
