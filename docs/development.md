# Development

(Back to the [README](../README.md). Contribution rules: [CONTRIBUTING.md](../CONTRIBUTING.md).)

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

## Example data

Populate a fresh install with believable demo data (fictional domains, documentation IPs)
— handy for exploring the UI or taking screenshots:

```bash
docker exec -w /app traefik-manager-api npx tsx scripts/seed-demo.ts         # create
docker exec -w /app traefik-manager-api npx tsx scripts/seed-demo.ts --undo  # remove
```

It refuses to run on a database that already holds domains or services.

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
