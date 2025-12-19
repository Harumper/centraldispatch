# Traefik Manager v2.0

Multi-instance Traefik management with visual drag & drop interface.

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    TRAEFIK MASTER                           │
│                   (Main Entrypoint)                         │
│                    Ports: 80, 443                           │
└─────────────────┬───────────────────┬───────────────────────┘
                  │                   │
      ┌───────────▼───────┐   ┌───────▼───────────┐
      │  DISPATCHER #1    │   │  DISPATCHER #2    │
      │  (*.app.com)      │   │  (*.api.com)      │
      └───────┬───────────┘   └───────┬───────────┘
              │                       │
    ┌─────────┴─────────┐   ┌─────────┴─────────┐
    │  Domain: app.com  │   │  Domain: api.com  │
    │  Routes:          │   │  Routes:          │
    │  - /web → svc1    │   │  - /v1 → svc3     │
    │  - /admin → svc2  │   │  - /v2 → svc4     │
    └───────────────────┘   └───────────────────┘
```

## Features

- **Multi-Traefik Architecture**: Master + multiple dispatchers
- **Visual Canvas**: Drag & drop interface with React Flow
- **Domain Management**: Create, assign, and route domains
- **OVH Integration**: Sync DNS records with OVH API
- **Auto SSL**: Let's Encrypt certificate management
- **Docker Native**: Deploy Traefik instances as containers

## Ports

| Service    | Port  | Description      |
|------------|-------|------------------|
| Backend    | 23000 | API Server       |
| Frontend   | 23001 | Web Interface    |
| PostgreSQL | 23002 | Database         |

## Quick Start

```bash
# 1. Run the setup script (generates .env with secure secrets)
./setup.sh

# 2. Start the stack
docker-compose up -d

# 3. Open the interface
open http://localhost:23001
```

The setup script will:
- Generate secure random secrets (JWT, encryption keys, passwords)
- Create the `.env` file automatically
- Create necessary directories
- Set up the Docker network

> **Note**: Save the credentials displayed after setup - they won't be shown again!

## Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `API_PORT` | Backend port | 23000 |
| `FRONTEND_PORT` | Frontend port | 23001 |
| `POSTGRES_PORT` | Database port | 23002 |
| `POSTGRES_USER` | DB username | traefik_manager |
| `POSTGRES_PASSWORD` | DB password | (set your own) |
| `KEYCLOAK_ENABLED` | Enable SSO | false |
| `KEYCLOAK_URL` | Keycloak server URL | - |

## Development

```bash
# Start in development mode
docker-compose up -d

# View logs
docker-compose logs -f backend
docker-compose logs -f frontend

# Run database migrations
docker-compose exec backend npx prisma migrate dev

# Open Prisma Studio
docker-compose exec backend npx prisma studio
```

## API Endpoints

### Traefik Instances
- `GET /api/traefik/instances` - List all instances
- `POST /api/traefik/instances` - Create instance
- `PUT /api/traefik/instances/:id` - Update instance
- `DELETE /api/traefik/instances/:id` - Delete instance
- `POST /api/traefik/instances/:id/deploy` - Deploy container
- `POST /api/traefik/instances/:id/start` - Start container
- `POST /api/traefik/instances/:id/stop` - Stop container

### Domains
- `GET /api/domains` - List all domains
- `POST /api/domains` - Create domain
- `PUT /api/domains/:id` - Update domain
- `PATCH /api/domains/:id/assign` - Assign to Traefik
- `DELETE /api/domains/:id` - Delete domain

### OVH
- `GET /api/ovh/credentials` - List credentials
- `POST /api/ovh/credentials` - Add credential
- `POST /api/ovh/credentials/:id/test` - Test connection
- `GET /api/ovh/credentials/:id/domains` - List OVH domains
- `POST /api/ovh/sync/:domainId` - Sync with OVH

## Tech Stack

- **Frontend**: React 18, React Flow, TailwindCSS, Zustand
- **Backend**: Node.js, Express, Prisma
- **Database**: PostgreSQL 16
- **Container**: Docker, Docker Compose
- **Auth**: Keycloak (optional)

## License

MIT
