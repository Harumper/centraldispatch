-- Track 1 lot 2-bis (data only, no schema change) — a skip-verify that acts on nothing is not kept.
-- Named after the previous migration (20261102000000) so Prisma applies it last.
-- insecureSkipVerify only affects https backends: a service with none has it reset to false (the safe
-- value — a backend turned https later starts verified). A service with AT LEAST one https backend keeps
-- its flag (one flag per service). No termination clean-up here: 20261101000000 already brought back to
-- the Master every domain its instance cannot terminate (a Dispatcher without Master included).
UPDATE "Service" s
SET "insecureSkipVerify" = false
WHERE s."insecureSkipVerify" = true
  AND NOT EXISTS (
    SELECT 1 FROM "ServiceBackend" sb WHERE sb."serviceId" = s."id" AND lower(sb."protocol") = 'https'
  );
