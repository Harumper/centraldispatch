-- Lot CM (core) — the cert-manager container: jobs the API writes and the cert-manager runs, and
-- its heartbeat / health summary.

-- CreateEnum
CREATE TYPE "CertJobKind" AS ENUM ('ISSUE', 'RENEW', 'ISSUE_MISSING', 'SYNC_TLS');

-- CreateEnum
CREATE TYPE "CertJobStatus" AS ENUM ('PENDING', 'RUNNING', 'DONE', 'FAILED');

-- CreateTable
CREATE TABLE "cert_jobs" (
    "id" TEXT NOT NULL,
    "kind" "CertJobKind" NOT NULL,
    "status" "CertJobStatus" NOT NULL DEFAULT 'PENDING',
    "payload" JSONB,
    "result" JSONB,
    "error" TEXT,
    "requestedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "cert_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cert_manager_state" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "startedAt" TIMESTAMP(3) NOT NULL,
    "beatAt" TIMESTAMP(3) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT false,
    "version" TEXT,
    "summary" JSONB,
    "driftReason" TEXT,

    CONSTRAINT "cert_manager_state_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "cert_jobs_status_createdAt_idx" ON "cert_jobs"("status", "createdAt");
