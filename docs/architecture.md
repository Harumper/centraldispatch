# Architecture

(Back to the [README](../README.md).)

## Architecture

```
                    Internet
                       |
              +--------+--------+
              |  TRAEFIK MASTER |   TLS termination
              |   Ports 80/443  |   ACME certificates
              +---+--------+---+
                  |        |
         +--------+    +--------+
         | DISP #1|    | DISP #2|   Domain-specific routing
         | *.a.com|    | *.b.com|   Plain HTTP from Master
         +---+----+    +---+----+
             |             |
        +----+----+   +----+----+
        |Service 1|   |Service 3|   Backend servers
        |Service 2|   |Service 4|   (shared across services)
        +---------+   +---------+
```

**A Master alone is enough.** It terminates TLS, issues every certificate and can route
domains straight to your services. **Dispatchers are optional**: add one when you want to
isolate a group of domains (its own Traefik process and config, reached by the Master over
the Docker network in plain HTTP) or to put a WAF in front of some of its domains.

## Operational canvas and real time

- **States, not decorations** — WAF running / stopped, certificate expiring or default served, split-DNS check failing, unreachable backend, static config changed (recreate required), config pending apply. Edges take the colour of the downstream state and animate only when healthy.
- **Click to inspect** — a container node opens a window with its live Docker stats (CPU, memory, network, disk) and actions (open page, logs, Recreate). An edge opens the Traefik flow it carries: requests/s, 2xx/3xx/4xx/5xx split, average and p95 latency. Domain and service nodes show their details and metrics. Windows are draggable, three at once, each linked to its element by a leader line.
- **Double-click to fix** — a node in alert opens the tab that addresses it (DNS, routes, certificate, backends, config).
- **Real time** — the API emits one coalesced `topology` event per batch of changes through SSE; every list and the canvas invalidate and refetch. Live stats keep a 5 s poll; a 5 min poll remains as a safety net.

<!-- screenshot: ../img_read_me/canvas-flow.png — an edge window with flow metrics (example.test data only) -->

![Canvas detail windows](../img_read_me/canvas-detail.png)

## Provider support (honest status)

| Capability | OVH | Cloudflare | Route53 / DigitalOcean / others |
|---|---|---|---|
| ACME DNS-01 as the **hub** credential (delegation) | ✅ | ✅ | roadmap |
| ACME DNS-01 **direct issuance** per domain | ✅ | ✅ | roadmap |
| ACME HTTP-01 per host | ✅ (no DNS credential needed) | ✅ | ✅ |
| Zone listing / credential test from the UI | ✅ | ✅ | roadmap |
| DynHost (dynamic IP → A record) | ✅ native login + API | roadmap (the update code exists, the credential wiring does not) | roadmap |

Anything marked *roadmap* is not wired yet. Traefik's ACME engine (lego) supports many more providers; adding one means a credential column set, its lego environment variables and a zone-listing call — the pattern is in place.

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 19, TypeScript 6, Vite 8, TailwindCSS 4 |
| State | Zustand 5, TanStack React Query 5 |
| Canvas | React Flow 11 |
| Backend | Node.js 20, Express 5, TypeScript 6 |
| ORM | Prisma 7 (PostgreSQL) |
| Database | PostgreSQL 16 |
| Auth | Local accounts (scrypt) and/or Keycloak SSO, server-side sessions |
| Containers | Docker + Dockerode |
| CI/CD | GitLab CI |

## Full feature list

## Features

- **Multi-Traefik Architecture** -- Master entry point + unlimited Dispatcher instances
- **Visual Canvas** -- Drag-and-drop topology view with React Flow
- **Domain Management** -- Create, assign, and route domains across instances
- **DNS providers** -- OVH and Cloudflare credentials (encrypted at rest), used for ACME DNS-01 and, for OVH, DynHost
- **Auto SSL** -- Let's Encrypt (ACME) with split-DNS for LAN-only services (no private CA); DNS-01 wildcard or HTTP-01 per host, chosen per domain
- **Live topology** -- real-time canvas with node states, container stats, Traefik flow metrics and actionable detail windows
- **Shared Backends** -- Define servers once, attach to multiple services with different ports
- **DynHost** -- Automatic dynamic DNS updates for home/dynamic IP setups
- **Docker Native** -- Deploy and manage Traefik containers from the UI
- **WAF** -- Optional ModSecurity/OWASP CRS, per domain (behind a Master): each domain sets its own mode, paranoia level and path exclusions, applied by host in its dispatcher's single WAF container (created with the first protected domain); image pinned by digest, updated from the WAF page
- **Notifications** -- Email, Discord, Signal alerts for service health, certificate expiry, updates
- **Authentication** -- local accounts (email + password) and/or Keycloak SSO, plus a break-glass emergency account
- **RBAC** -- Role-based access control (Admin, Operator, Viewer)
- **Guided first run** -- install-token setup wizard, guided tour and first-steps checklist
- **Container Updates** -- Detect and apply Traefik image updates from the UI
- **i18n** -- English and French out of the box
- **Snapshots** -- export / import of the whole configuration (credentials stay encrypted)
- **Dark Theme** -- Dark, dim, and light themes
