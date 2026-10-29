-- Lot T3.3b — every agent deployment is attached to its domain: `agent_deployments.domainId` becomes NOT NULL.
-- Every write sets it since lot T3.1 (20261112000000 added it, nullable, with its backfill); the unique index of T2
-- (one deployment per domain) is unchanged (option D). Counted before: production holds 0 row (0 NULL).
-- A row still without a domain makes this migration FAIL — on purpose: such a row is resolved (attached or deleted),
-- never guessed nor dropped here. Replayable (SET NOT NULL on a NOT NULL column is a no-op).
-- Pro table: declared in tests/migrations-ee-inert.test.ts. Named after 20261112000000_agent_deployment_domain.

-- AlterTable
ALTER TABLE "agent_deployments" ALTER COLUMN "domainId" SET NOT NULL;
