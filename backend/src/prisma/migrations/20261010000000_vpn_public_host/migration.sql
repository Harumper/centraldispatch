-- VPN: the ports move to the .env (VPN_LISTEN_PORT / VPN_PUBLIC_PORT); settings keep only the
-- public NAME. Rename the column (data kept) and strip a trailing ":port" from the value.
ALTER TABLE "vpn_settings" RENAME COLUMN "publicEndpoint" TO "publicHost";

UPDATE "vpn_settings"
SET "publicHost" = regexp_replace("publicHost", ':[0-9]+$', '')
WHERE "publicHost" ~ ':[0-9]+$';
