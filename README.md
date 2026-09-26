# CentralDispatch

**Multi-instance Traefik reverse proxy manager with visual drag-and-drop interface.**

Manage multiple Traefik instances (Master + Dispatchers), domains, SSL certificates, services, and backends from a single web UI. Built for teams running microservices behind Traefik.

---

## Features

- **Multi-Traefik Architecture** -- Master entry point + unlimited Dispatcher instances
- **Visual Canvas** -- Drag-and-drop topology view with React Flow
- **Domain Management** -- Create, assign, and route domains across instances
- **OVH DNS Integration** -- Sync DNS records automatically via OVH API
- **Auto SSL** -- Let's Encrypt (ACME) with split-DNS for LAN-only services (no private CA)
- **Shared Backends** -- Define servers once, attach to multiple services with different ports
- **DynHost** -- Automatic dynamic DNS updates for home/dynamic IP setups
- **Docker Native** -- Deploy and manage Traefik containers from the UI
- **WAF** -- Optional ModSecurity/OWASP CRS integration per instance
- **Notifications** -- Email, Discord, Signal alerts for service health, certificate expiry, updates
- **RBAC** -- Role-based access control (Admin, Operator, Viewer) with optional Keycloak SSO
- **Container Updates** -- Detect and apply Traefik image updates from the UI
- **i18n** -- English and French out of the box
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

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 19, TypeScript 6, Vite 8, TailwindCSS 4 |
| State | Zustand 5, TanStack React Query 5 |
| Canvas | React Flow 11 |
| Backend | Node.js 20, Express 5, TypeScript 6 |
| ORM | Prisma 7 (PostgreSQL) |
| Database | PostgreSQL 16 |
| Auth | Keycloak SSO (optional) + session-based |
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
| Backend API | 23000 | REST API |
| PostgreSQL | 23002 | Database |
| DNS Admin | 23080 | Technitium DNS UI |
| DNS | 23053 | DNS Server |

## Configuration

Copy `.env.example` to `.env` and adjust:

```bash
cp .env.example .env
```

### Required Variables

| Variable | Description |
|----------|-------------|
| `SERVER_HOST` | Server IP or hostname |
| `POSTGRES_PASSWORD` | Database password |
| `JWT_SECRET` | JWT signing key (`openssl rand -base64 32`) |
| `ENCRYPTION_KEY` | Data encryption key (32 characters) |
| `SESSION_SECRET` | Session signing key (`openssl rand -base64 32`) |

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
| `KEYCLOAK_ENABLED` | `false` | Set `true` to use Keycloak SSO as the real auth backend in production. |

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

# Start in production mode
docker compose -f docker-compose.prod.yml up -d
```

### Security Checklist

- [ ] Change all default passwords in `.env`
- [ ] Set `NODE_ENV=production`
- [ ] Set `SECURE_COOKIES=true` (requires HTTPS)
- [ ] Enable Keycloak SSO for real authentication
- [ ] Configure a firewall -- only expose ports 80/443 to the internet
- [ ] Set up regular database backups
- [ ] Review the RBAC permissions for your team

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for guidelines.

## License

[MIT](LICENSE)
