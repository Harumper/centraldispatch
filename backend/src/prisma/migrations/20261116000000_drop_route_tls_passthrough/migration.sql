-- Retrait de la terminaison Backend, lot C — the per-host passthrough flag goes: CentralDispatch ends the public TLS at
-- the Master or at the Dispatcher, nowhere else. Nothing reads "Route"."tlsPassthrough" since lot B (no API, no guard, no
-- generation); the snapshot restore and the YAML import never carried it. Core table, core migration. Replayable
-- (IF EXISTS). 20261114000000_route_tls_passthrough is left as it was (never rewritten). Named after
-- 20261115000000_drop_agent_tables.

-- AlterTable
ALTER TABLE "Route" DROP COLUMN IF EXISTS "tlsPassthrough";
