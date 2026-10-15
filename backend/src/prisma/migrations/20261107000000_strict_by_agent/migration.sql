-- Track 2 brique 3 Part B (ee/agent) — who set a junction's strict verification: a cert agent (true, removable by the
-- automation) or a person (false, never touched by it). Named after 20261106000000. Additive, default false.
ALTER TABLE "ServiceBackend" ADD COLUMN "verifyByAgent" BOOLEAN NOT NULL DEFAULT false;
