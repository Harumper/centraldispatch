-- Étape 5 (Pro, ee/masterHa) — standby hosts of a Master: a cd-agent mirroring its data plane.


-- CreateTable
CREATE TABLE "ha_standby_hosts" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "masterId" TEXT NOT NULL,
    "consumerId" TEXT NOT NULL,
    "replicas" INTEGER NOT NULL DEFAULT 2,
    "lastSyncAt" TIMESTAMP(3),
    "lastDigest" TEXT,
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ha_standby_hosts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ha_standby_hosts_name_key" ON "ha_standby_hosts"("name");

-- CreateIndex
CREATE UNIQUE INDEX "ha_standby_hosts_consumerId_key" ON "ha_standby_hosts"("consumerId");

-- CreateIndex
CREATE INDEX "ha_standby_hosts_masterId_idx" ON "ha_standby_hosts"("masterId");

-- AddForeignKey
ALTER TABLE "ha_standby_hosts" ADD CONSTRAINT "ha_standby_hosts_masterId_fkey" FOREIGN KEY ("masterId") REFERENCES "TraefikInstance"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ha_standby_hosts" ADD CONSTRAINT "ha_standby_hosts_consumerId_fkey" FOREIGN KEY ("consumerId") REFERENCES "CertConsumer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
