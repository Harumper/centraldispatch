-- Lot passthrough (option B), P1 — per-host flag: the BACKEND terminates the host's public TLS (a TCP passthrough
-- router, HostSNI on :443 of the instance that terminates). Orthogonal to "Domain"."tlsTermination", which gains no
-- value. Core table ("Route"), core migration: default false → nothing changes until an admin sets it (lot P4).
-- Replayable (IF NOT EXISTS). Named after 20261113000000_agent_deployment_domain_required.

-- AlterTable
ALTER TABLE "Route" ADD COLUMN IF NOT EXISTS "tlsPassthrough" BOOLEAN NOT NULL DEFAULT false;
