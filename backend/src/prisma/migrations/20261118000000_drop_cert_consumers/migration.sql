-- The broker consumers' tables — the last remnant of the DNS-01 broker and the cert agent (lots 4-6), without any
-- reader since lot D1-back — are dropped. Read first: the only foreign key pointing at "CertConsumer" is
-- "CertConsumerDomain_consumerId_fkey" (the three others went with their tables, migration 20261115000000), so
-- "CertConsumerDomain" goes first; each table takes its own outgoing keys (to "Domain", "TraefikInstance",
-- "Backend") and indexes with it — no CASCADE. The "consumerId" columns of "IssuedCertificate", "CertIssuanceLog"
-- and "AcmeChallengeRecord" were never foreign keys (free columns, still read by the certificate socle) and stay,
-- as do "IssuedCertificate"."owner" and the "CertCustody" enum. Pro migration (declared in
-- tests/migrations-ee-inert.test.ts). Replayable (IF EXISTS). Named after 20261117000000_drop_domain_acme_credential.

-- DropTable
DROP TABLE IF EXISTS "CertConsumerDomain";

-- DropTable
DROP TABLE IF EXISTS "CertConsumer";
