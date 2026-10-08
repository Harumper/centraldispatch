-- Branded error pages: a route may opt in to branding ALL its errors (4xx included) — websites only.
-- AlterTable
ALTER TABLE "Route" ADD COLUMN     "brandAllErrors" BOOLEAN NOT NULL DEFAULT false;
