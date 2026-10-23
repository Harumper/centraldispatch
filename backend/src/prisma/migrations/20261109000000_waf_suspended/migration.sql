-- WAF lot A — a Dispatcher's WAF SUSPENDED by an admin (every domain generated DetectionOnly, container and routing
-- kept). Named after 20261108000000_waf_per_domain so Prisma applies it last. Default false: nothing suspended.
ALTER TABLE "TraefikInstance" ADD COLUMN "wafSuspended" BOOLEAN NOT NULL DEFAULT false;
