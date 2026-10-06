-- Delegation D0 (opt-in, DELEGATION_ENABLED): a dedicated CLIENT role and the containers granted
-- to each client (perimeter = their subtree). Nothing is visible to a client until D1+.
-- AlterEnum
ALTER TYPE "UserRole" ADD VALUE 'CLIENT';

-- CreateTable
CREATE TABLE "user_instance_grants" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "traefikId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_instance_grants_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "user_instance_grants_traefikId_idx" ON "user_instance_grants"("traefikId");

-- CreateIndex
CREATE UNIQUE INDEX "user_instance_grants_userId_traefikId_key" ON "user_instance_grants"("userId", "traefikId");

-- AddForeignKey
ALTER TABLE "user_instance_grants" ADD CONSTRAINT "user_instance_grants_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_instance_grants" ADD CONSTRAINT "user_instance_grants_traefikId_fkey" FOREIGN KEY ("traefikId") REFERENCES "TraefikInstance"("id") ON DELETE CASCADE ON UPDATE CASCADE;
