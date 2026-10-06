-- VPN module (opt-in, VPN_ENABLED): singleton settings row of the Nebula socle.
-- CreateTable
CREATE TABLE "vpn_settings" (
    "id" TEXT NOT NULL DEFAULT 'vpn',
    "cidr" TEXT NOT NULL DEFAULT '10.88.0.0/16',
    "publicEndpoint" TEXT,
    "caCert" TEXT,
    "caKeyEnc" TEXT,
    "caExpiresAt" TIMESTAMP(3),
    "nodeAddress" TEXT,
    "nodeCert" TEXT,
    "nodeKeyEnc" TEXT,
    "nodeExpiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "vpn_settings_pkey" PRIMARY KEY ("id")
);
