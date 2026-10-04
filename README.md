# CentralDispatch

**Multi-instance Traefik manager with a live operational canvas, split-DNS Let's Encrypt and multi-provider ACME.**

Manage several Traefik instances (one Master, any number of Dispatchers), domains, certificates, services and backends from one web UI. Designed for homelabs and small teams that want publicly trusted certificates on LAN-only services without opening ports or running a private CA.

<!-- Badges are added at publication time (CI status, license, release). -->

---

## Why CentralDispatch

- **Split-DNS Let's Encrypt** — the pillar: a domain served only on your LAN still gets a real Let's Encrypt wildcard certificate through DNS-01, resolved internally by the bundled Technitium DNS. No port 80/443 exposure, no private CA to distribute.
- **Operational canvas** — the topology as it really is, live: Internet → Master → (WAF) → Dispatcher → domains → services. Node states (certificate, split-DNS check, unreachable backend, recreate required), edges coloured by downstream health, a click opens a window with live Docker stats or Traefik flow metrics (req/s, status codes, latency) and the actions that fix the problem. Up to three draggable windows, each linked to its element.
- **Real time** — the backend pushes a topology event on every change (Server-Sent Events); canvas, dashboard and lists refresh within the second.
- **Multi-provider ACME** — one DNS credential model: OVH and Cloudflare today, the hub/delegation model for domains outside your DNS account, or direct issuance per domain.
- **WAF per dispatcher** — optional ModSecurity / OWASP CRS container in front of any dispatcher, with per-domain exclusions.

<!-- screenshot: docs/images/canvas.png — the canvas with two open windows (example.test data only) -->
<!-- screenshot: docs/images/domain-certificate.png — a domain's Certificate tab after issuance -->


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
- **WAF** -- Optional ModSecurity/OWASP CRS integration per instance
- **Notifications** -- Email, Discord, Signal alerts for service health, certificate expiry, updates
- **Authentication** -- local accounts (email + password) and/or Keycloak SSO, plus a break-glass emergency account
- **RBAC** -- Role-based access control (Admin, Operator, Viewer)
- **Guided first run** -- install-token setup wizard, guided tour and first-steps checklist
- **Container Updates** -- Detect and apply Traefik image updates from the UI
- **i18n** -- English and French out of the box
- **Snapshots** -- export / import of the whole configuration (credentials stay encrypted)
- **Dark Theme** -- Dark, dim, and light themes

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
the Docker network in plain HTTP) or to put a WAF in front of that group only.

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

## Quick Start

### Prerequisites

- Docker and Docker Compose
- Git

### Installation

```bash
# Clone the repository
git clone https://github.com/your-org/centraldispatch.git
cd centraldispatch

# Run the setup script (generates secure .env)
chmod +x setup.sh
./setup.sh

# Start the stack
docker compose up -d

# Open the interface
open http://localhost:23001
```

The setup script will:
- Generate secure random secrets (JWT, encryption keys, session secret)
- Create the `.env` file with strong passwords
- Create necessary directories (certs, traefik-instances)
- Set up the Docker network

> **Save the credentials displayed after setup -- they won't be shown again.**

### Default Ports

| Service | Port | Description |
|---------|------|-------------|
| Frontend | 23001 | Web Interface |
| Backend API | 23000 (localhost only) | REST API, reached through the UI at `/api` |
| PostgreSQL | 23002 | Database |
| DNS Admin | 23080 | Technitium DNS UI |
| DNS | 23053 | DNS Server |

## First-run walkthrough: from zero to a domain serving HTTPS

A linear path. Each step is a page of the UI; nothing here requires editing files after the setup script.

### 1. Start the stack and read the install token

```bash
./setup.sh && docker compose up -d
docker logs traefik-manager-api
```

As long as no administrator exists, the API prints a **FIRST-RUN SETUP** box with a
single-use **install token** at every start. Reading it requires access to the server's
logs, so whoever holds it is the operator of the machine. A restart prints a new one until
an administrator is created.

### 2. Run the setup wizard

Open `http://<SERVER_HOST>:23001`. A fresh install lands on the setup wizard:

1. **Administrator** — with local login (the default without Keycloak): email, name,
   password (12 characters minimum, common passwords refused) and the install token.
   With Keycloak: sign in through SSO first, then **claim** the administrator role with
   the install token. No SSO user is ever promoted automatically.
2. **Certificates** — the ACME (Let's Encrypt) email. It is mandatory: setup cannot be
   completed without it.
3. **First Master** — name and ports (80/443 by default). The wizard checks port
   conflicts with your other instances; deploying it right away is optional.
4. **Done** — you land on the dashboard.

The wizard can be resumed: going back is possible and the Master is never created twice.

### 3. Follow the guided tour and the checklist

On first sign-in the dashboard offers a **guided tour** that walks through creating a
domain and a service on the real interface. It can be skipped and replayed later from
**Settings → Account**. The dashboard also shows a **First steps** checklist (Master
created, Master started, first domain, first service) whose items link to the right page;
it disappears when everything is done or when you hide it. Both are remembered per user.

### 4. Add a DNS credential

**OVH Credentials → Add credential** (the page handles every provider; the menu label still says OVH):

- **OVH**: application key, application secret, consumer key, endpoint — from `https://api.ovh.com/createToken/` with GET/POST/PUT/DELETE on `/domain/*`.
- **Cloudflare**: a **scoped API token** with exactly `Zone:Read` + `DNS:Edit` on your zones, created at `https://dash.cloudflare.com/profile/api-tokens`. Never the Global API Key. A second Zone:Read token is optional.

Use **Test connection**: it verifies the token and lists the zones the credential can see. Secrets are encrypted at rest with `ENCRYPTION_KEY`.

### 5. Choose how certificates are issued

Two models, both DNS-01, selectable per domain:

- **Hub delegation (default)** — **Settings → Certificates**: pick the emission credential (the *hub*) and its hub zone. Domains outside that DNS account delegate their challenge with one CNAME, `_acme-challenge.<domain> → _acme-challenge.<hub zone>`, created once at their registrar. The domain wizard checks it for you.
- **Direct issuance** — in the domain's Certificate tab (or the wizard), choose *Direct issuance* and a credential: the domain issues with its own account, no CNAME. The zone must be in that account; the UI checks it.

A domain can also use **HTTP-01 per host** (one certificate per sub-domain, validated on port 80, no DNS credential) when it is publicly reachable.

### 6. Create the first domain

**Domains → New domain**: name, instance, certificate mode (DNS-01 wildcard, recommended; HTTP-01 per host), issuance (hub or direct), optional DynHost. For a LAN-only domain tick *internal DNS zone*: the bundled Technitium resolves it to your Traefik's LAN IP and the TXT blocker keeps the wildcard from leaking (**Settings → DNS** holds the LAN IP and ranges). Then add a **Service** (a backend host and port) and a route.

### 7. Verify

The domain's **Certificate** tab shows the live TLS handshake, the ACME logs of its instance and the certificate state from the daily sweep. In the browser, `https://app.<your domain>` serves your service with a Let's Encrypt certificate. On the **Canvas**, the domain node turns healthy and a click on it shows its routers' live metrics.

<!-- screenshot: docs/images/first-run-wizard.png — the domain wizard, issuance step (example.test data only) -->

## Authentication and users

Three ways in, which can coexist:

- **Local accounts** — email + password, hashed with scrypt, with a lockout after repeated
  failures. On by default when Keycloak is off; `LOCAL_AUTH_ENABLED=true` keeps them next
  to Keycloak, `false` makes SSO the only door.
- **Keycloak SSO** (`KEYCLOAK_ENABLED=true`) — an SSO identity is linked to an existing
  account only when Keycloak reports the email as **verified**.
- **Emergency account** (break glass) — for recovery only, enabled from the server for a
  limited window (default 4 h), whatever the other settings:

```bash
# once: create the emergency account (asks for a password, 16 characters minimum)
docker exec -it traefik-manager-api node scripts/setup-emergency.js
# activate it, then sign in with "Emergency access" on the login page
docker exec -it traefik-manager-api node scripts/enable-emergency.js
```

**Users** (administrators only) creates accounts in one of two forms:

- **Local** — the server generates a **temporary password**, shown once; the user must
  change it at first sign-in.
- **SSO-only** — no password; the user signs in through Keycloak. An administrator can
  later give such an account an initial password if local login is on.

Roles: **viewer** (read-only), **operator** (view, deploy, start, stop — no deletion, no
user management), **admin** (everything). The app refuses changes that would leave no
usable administrator, and warns at boot when the configured login methods lock every admin
out. Roles set the *level* of action, not the *scope*: see [Security](#security).

## Operational canvas and real time

- **States, not decorations** — WAF running / stopped, certificate expiring or default served, split-DNS check failing, unreachable backend, static config changed (recreate required), config pending apply. Edges take the colour of the downstream state and animate only when healthy.
- **Click to inspect** — a container node opens a window with its live Docker stats (CPU, memory, network, disk) and actions (open page, logs, Recreate). An edge opens the Traefik flow it carries: requests/s, 2xx/3xx/4xx/5xx split, average and p95 latency. Domain and service nodes show their details and metrics. Windows are draggable, three at once, each linked to its element by a leader line.
- **Double-click to fix** — a node in alert opens the tab that addresses it (DNS, routes, certificate, backends, config).
- **Real time** — the API emits one coalesced `topology` event per batch of changes through SSE; every list and the canvas invalidate and refetch. Live stats keep a 5 s poll; a 5 min poll remains as a safety net.

<!-- screenshot: docs/images/canvas-flow.png — an edge window with flow metrics (example.test data only) -->

## Configuration

Copy `.env.example` to `.env` and adjust:

```bash
cp .env.example .env
```

### Required Variables

| Variable | Description |
|----------|-------------|
| `SERVER_HOST` | Server IP or hostname, as your browser reaches it |
| `POSTGRES_PASSWORD` | Database password |
| `JWT_SECRET` | JWT signing key (`openssl rand -base64 32`) |
| `ENCRYPTION_KEY` | Data encryption key (32 characters) |
| `SESSION_SECRET` | Session signing key (`openssl rand -base64 32`) |
| `DNS_ADMIN_PASSWORD` | Bundled Technitium admin password (12 characters minimum) |
| `CI_REGISTRY_IMAGE` | **Production only**: registry path of your `api` / `ui` images, read by `docker-compose.prod.yml`. Leaving the placeholder makes the pull fail, or silently keeps an old local image running |

`SERVER_HOST` must be the address your browser reaches; with a wrong value the UI loads
forever.
The optional world-latency popover (Globalping, opt-in in Settings) needs outbound access
to `api.globalping.io` from the API container — allow it if you filter egress. The first administrator, the ACME email and the first Master are **not** set in
`.env`: the setup wizard asks for them. `.env.example` marks every variable as required or
optional.

### Optional: Keycloak SSO

```env
KEYCLOAK_ENABLED=true
KEYCLOAK_URL=https://keycloak.example.com
KEYCLOAK_REALM=master
KEYCLOAK_CLIENT_ID=centraldispatch
KEYCLOAK_CLIENT_SECRET=your-client-secret
```

### Optional: Notifications

Configure via the web UI at **Notifications > Add Channel**:
- **Email** -- SMTP server configuration
- **Discord** -- Webhook URL
- **Signal** -- Signal CLI REST API

### Security-related variables

`.env.example` is the source of truth for variable names. The security-relevant ones:

| Variable | Default | Description |
|----------|---------|-------------|
| `ALLOW_DEV_AUTOLOGIN` | `false` | **Local development only.** When `true` (and Keycloak is off and `NODE_ENV` is not `production`), grants an admin session with no login. A fresh clone is fail-closed (requires a real login). **Never set this on a production or exposed instance** — it is an unauthenticated admin bypass. |
| `HEALTHCHECK_BLOCK_PRIVATE_IPS` | `false` | When `true`, the backend health-check refuses targets on private/ULA ranges in addition to loopback / link-local / cloud-metadata (always blocked). Leave `false` if your backends are on a private network (the common case for a reverse proxy). |
| `KEYCLOAK_ENABLED` | `false` | Set `true` to sign in through Keycloak SSO. |
| `LOCAL_AUTH_ENABLED` | on unless Keycloak is on | Local password login. `true` keeps it next to Keycloak, `false` disables it. Read at start: check **Users** before turning a method off. |
| `TRUST_PROXY_HOPS` | `1` | Reverse-proxy hops in front of the API, used for the client IP (rate limits, lockout, audit). `1` = the UI's nginx, the shipped setup. Add one per extra proxy in front; never more than you really have. |
| `SECURE_COOKIES` | `false` | Set `true` when the UI is served over HTTPS. |

> **Startup secret guard:** in production the app **refuses to boot** if `ENCRYPTION_KEY`,
> `SESSION_SECRET`, `JWT_SECRET`, the Keycloak client secret, or the database password is
> missing, too short, or still a placeholder from `.env.example`. Generate real values
> (`openssl rand -base64 48`) — do not ship the examples. In development it warns instead.

## Security

**CentralDispatch is single-tenant: there is no per-user isolation.** Every
authenticated user acts on **all** managed instances, domains and containers. RBAC
(`viewer` / `operator` / `admin`) gates the *level* of action, not the *scope* — it does
not restrict *which* resources a user can see or touch. Only grant accounts to people you
trust with the whole managed infrastructure, and do not expose the app as a partitioned
multi-user service.

Do **not** enable `ALLOW_DEV_AUTOLOGIN` in production. See [SECURITY.md](SECURITY.md) for
the full security model, threat scope, known single-tenant limitations, and the reporting
policy.

## Development

```bash
# Start in development mode (hot reload)
docker compose up -d

# Backend logs
docker compose logs -f backend

# Frontend logs (Vite dev server)
docker compose logs -f frontend

# Database management
docker compose exec backend npx prisma studio

# Run frontend tests
cd frontend && npm test

# Type checking
cd frontend && npm run typecheck
cd backend && npm run typecheck
```

### Project Structure

```
centraldispatch/
├── backend/
│   ├── src/
│   │   ├── index.ts              # Express app entry point
│   │   ├── config/               # Database, environment
│   │   ├── middleware/            # Auth, RBAC
│   │   ├── routes/               # Express route handlers
│   │   ├── services/             # Business logic
│   │   ├── utils/                # Helpers
│   │   └── prisma/
│   │       └── schema.prisma     # Database schema
│   ├── prisma.config.ts
│   ├── Dockerfile / Dockerfile.prod
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── components/           # Reusable components (DataView, etc.)
│   │   ├── pages/                # Page components
│   │   ├── services/api.ts       # API client
│   │   ├── stores/               # Zustand stores
│   │   ├── hooks/                # Custom hooks
│   │   ├── i18n/                 # Translations (en, fr)
│   │   └── types/                # TypeScript definitions
│   ├── vite.config.js
│   ├── eslint.config.js
│   ├── Dockerfile / Dockerfile.prod
│   └── package.json
├── docker-compose.yml            # Development
├── docker-compose.prod.yml       # Production
├── .gitlab-ci.yml                # CI/CD pipeline
├── setup.sh                      # First-time setup
└── .env.example                  # Environment template
```

## API Overview

### Traefik Instances
```
GET    /api/traefik/instances          List all instances
POST   /api/traefik/instances          Create instance
PUT    /api/traefik/instances/:id      Update instance
DELETE /api/traefik/instances/:id      Delete instance
POST   /api/traefik/instances/:id/deploy  Deploy container
```

### Domains
```
GET    /api/domains                    List all domains
POST   /api/domains                    Create domain
PUT    /api/domains/:id                Update domain
PATCH  /api/domains/:id/assign         Assign to Traefik instance
DELETE /api/domains/:id                Delete domain
```

### Services
```
GET    /api/services                   List all services
POST   /api/services                   Create service
PUT    /api/services/:id               Update service
DELETE /api/services/:id               Delete / archive service
POST   /api/services/:id/health        Health check
```

### Backends (Shared Servers)
```
GET    /api/backends                   List all backends
POST   /api/backends                   Create backend
PUT    /api/backends/:id               Update backend
DELETE /api/backends/:id               Delete backend
POST   /api/backends/:id/check         Reachability check
```

### Notifications
```
GET    /api/notifications/channels     List channels
POST   /api/notifications/channels     Create channel
POST   /api/notifications/channels/:id/test  Test notification
```

## Production Deployment

The included GitLab CI pipeline builds Docker images and deploys via SSH:

```yaml
# .gitlab-ci.yml stages:
# 1. build  -- Build Docker images, push to registry
# 2. deploy -- Pull images on server, docker compose up
```

### Manual production deployment:

```bash
# Build production images
docker compose -f docker-compose.prod.yml build

# Start in production mode (CI_REGISTRY_IMAGE and IMAGE_TAG come from .env)
docker compose -f docker-compose.prod.yml up -d

# First start only: the install token for the setup wizard
docker logs traefik-manager-api

# Upgrading a database created before versioned migrations existed:
# one-time switch required BEFORE the new image boots — see docs/database-migrations.md
```

### Security Checklist

- [ ] Change all default passwords in `.env`
- [ ] Set `NODE_ENV=production`
- [ ] Set `SECURE_COOKIES=true` (requires HTTPS)
- [ ] Set `CI_REGISTRY_IMAGE` (and preferably a commit SHA as `IMAGE_TAG`), then check the running image is the one you built
- [ ] Choose the login methods (`LOCAL_AUTH_ENABLED`, `KEYCLOAK_ENABLED`) and keep `ALLOW_DEV_AUTOLOGIN=false`
- [ ] Create the emergency account and store its password offline
- [ ] Configure a firewall -- only expose ports 80/443 to the internet
- [ ] Set up regular database backups
- [ ] Review the RBAC permissions for your team

## Documentation

The in-app **Documentation** page covers Traefik instances, domains, services and load balancing, backends, Docker, local DNS (split-DNS), WAF, notifications and container updates. [docs/dynhost-ovh.md](docs/dynhost-ovh.md) details the DynHost protocols, and [docs/database-migrations.md](docs/database-migrations.md) the versioned database migrations (including the one-time switch of a database created before them).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Opening a pull request means accepting the [Contributor License Agreement](CLA.md): you keep the copyright of your contribution and grant the maintainer the rights needed to distribute the project, including under other terms. Please read [SECURITY.md](SECURITY.md) before touching authentication, secrets or the Docker socket, and follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Development & AI assistance

CentralDispatch was developed with AI assistance (Anthropic's Claude), under the direction and review of the maintainer: architecture, security decisions, code review and validation on real deployments are the maintainer's. See [NOTICE](NOTICE).

## License

CentralDispatch is licensed under the **GNU Affero General Public License v3.0 or later** — see [LICENSE](LICENSE). In plain words: you may use, study, modify and redistribute it; if you modify it and let others use it over a network (for example as a hosted service), you must publish your modified source under the same license. Third-party components keep their own licenses, listed in [THIRD_PARTY.md](THIRD_PARTY.md).
