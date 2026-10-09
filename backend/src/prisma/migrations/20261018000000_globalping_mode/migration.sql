-- Globalping: measure over HTTP by default (an HTTPS HEAD, latency = TCP connect); ICMP ping stays
-- an option — a WAN that filters ICMP made every ping probe fail.
-- CreateEnum
CREATE TYPE "GlobalpingMode" AS ENUM ('HTTP', 'PING');

-- AlterTable
ALTER TABLE "AppSettings" ADD COLUMN     "globalpingMode" "GlobalpingMode" NOT NULL DEFAULT 'HTTP';
