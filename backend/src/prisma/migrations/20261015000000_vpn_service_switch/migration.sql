-- Pro (ee/vpn): the VPN stack (node + enrollment relay) is now created/started/stopped by
-- CentralDispatch from Settings, no longer by `docker compose --profile vpn`.

-- AlterTable
ALTER TABLE "vpn_settings" ADD COLUMN     "serviceEnabled" BOOLEAN NOT NULL DEFAULT false;

-- An install whose VPN is already activated was running its stack through compose: keep it running
-- (CentralDispatch adopts the existing containers at start-up).
UPDATE "vpn_settings" SET "serviceEnabled" = true WHERE "caCert" IS NOT NULL AND "nodeCert" IS NOT NULL;
