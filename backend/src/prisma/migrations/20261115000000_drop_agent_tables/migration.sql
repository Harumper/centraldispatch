-- Retrait de l'agent, lot 6 — the four tables the certificate agent and multi-host HA used, dead since lots 3-5, are
-- dropped with their two enums. Read first: every foreign key of these tables is OUTGOING (to "CertConsumer",
-- "Service", "Domain", "TraefikInstance"); no table references them — dropping them removes only their own
-- constraints. KEPT: "CertConsumer" and its agent columns (referenced by the certificate socle's tables; a later,
-- gated item), "Route"."tlsPassthrough" (the Backend target), "ServiceBackend"."verifyByAgent" (inert).
-- Pro migration (declared in tests/migrations-ee-inert.test.ts). Replayable (IF EXISTS). Named after
-- 20261114000000_route_tls_passthrough.

-- DropTable
DROP TABLE IF EXISTS "agent_deployments";

-- DropTable
DROP TABLE IF EXISTS "agent_registrations";

-- DropTable
DROP TABLE IF EXISTS "ha_standby_hosts";

-- DropTable
DROP TABLE IF EXISTS "agent_pki";

-- DropEnum
DROP TYPE IF EXISTS "AgentRegistrationStatus";

-- DropEnum
DROP TYPE IF EXISTS "AgentReloadKind";
