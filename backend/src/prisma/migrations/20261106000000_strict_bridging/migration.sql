-- Track 2 brique 3 — real strict bridging: trust anchors (private CA or pinned certificate, public material) and the
-- per-junction verification (server name decoupled from the host, optional anchor), plus the probed certificate SANs.
-- Named after 20261105000000 so Prisma applies it last. Additive; existing junctions keep public-roots verification.
CREATE TYPE "TrustAnchorKind" AS ENUM ('CA', 'PIN');

CREATE TABLE "TrustAnchor" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "TrustAnchorKind" NOT NULL DEFAULT 'CA',
    "pem" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "subject" TEXT,
    "notAfter" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "TrustAnchor_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "TrustAnchor_fingerprint_key" ON "TrustAnchor"("fingerprint");

ALTER TABLE "ServiceBackend"
  ADD COLUMN "tlsSans" TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "verifyServerName" TEXT,
  ADD COLUMN "verifyAnchorId" TEXT;
CREATE INDEX "ServiceBackend_verifyAnchorId_idx" ON "ServiceBackend"("verifyAnchorId");
ALTER TABLE "ServiceBackend" ADD CONSTRAINT "ServiceBackend_verifyAnchorId_fkey" FOREIGN KEY ("verifyAnchorId") REFERENCES "TrustAnchor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
