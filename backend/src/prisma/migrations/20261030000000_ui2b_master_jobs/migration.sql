-- Lot UI-2b: the Master switch and the acme.json import, jobs run by the API (never by the cert-manager).
ALTER TYPE "CertJobKind" ADD VALUE 'MASTER_ENABLE';
ALTER TYPE "CertJobKind" ADD VALUE 'MASTER_DISABLE';
ALTER TYPE "CertJobKind" ADD VALUE 'ACME_IMPORT';
