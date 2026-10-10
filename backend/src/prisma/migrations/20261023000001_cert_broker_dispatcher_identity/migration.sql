-- Lot 5 (Pro, ee/delegation) — the broker machine identity of a Dispatcher terminating TLS:
-- CD keeps its secret encrypted to inject it into the Dispatcher (lego httpreq).

-- AlterTable
ALTER TABLE "CertConsumer" ADD COLUMN     "instanceId" TEXT,
ADD COLUMN     "secretEnc" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "CertConsumer_instanceId_key" ON "CertConsumer"("instanceId");

-- AddForeignKey
ALTER TABLE "CertConsumer" ADD CONSTRAINT "CertConsumer_instanceId_fkey" FOREIGN KEY ("instanceId") REFERENCES "TraefikInstance"("id") ON DELETE CASCADE ON UPDATE CASCADE;
