-- Certificate socle, lot 2: where the Master's certificates come from. TRAEFIK_ACME (default) keeps
-- today's behaviour; CD_FILES is set only by the guarded switch (import + coverage check first).
-- CreateEnum
CREATE TYPE "MasterTlsSource" AS ENUM ('TRAEFIK_ACME', 'CD_FILES');

-- AlterTable
ALTER TABLE "AppSettings" ADD COLUMN     "masterTlsSource" "MasterTlsSource" NOT NULL DEFAULT 'TRAEFIK_ACME';
