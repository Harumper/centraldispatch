-- Agents are CENTRAL only (the ISOLATED mode of agents was removed, lots S1 / F1): the agents (a consumer WITH a
-- backend) and their deployments still marked ISOLATED become CENTRAL — CentralDispatch issues and pushes from now on.
-- Every OTHER machine identity keeps its custody: a Dispatcher, a standby host, a DNS-01 client (no backendId).
-- Data only, idempotent (an agent already CENTRAL is left as it is). Named after 20261110000000_backend_access_grants.

-- UpdateData
UPDATE "CertConsumer" SET "custody" = 'CENTRAL' WHERE "backendId" IS NOT NULL AND "custody" = 'ISOLATED';

-- UpdateData
UPDATE "agent_deployments" SET "custody" = 'CENTRAL' WHERE "custody" = 'ISOLATED';
