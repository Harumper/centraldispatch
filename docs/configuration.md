# Configuration

Every variable, required vs optional. `.env.example` (and `backend/.env.example`) stay the
source of truth for names and defaults. (Back to the [README](../README.md).)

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

### Optional: delegation — client accounts (module)

Opt-in module for **client** accounts that see and operate only the containers granted to
them. Off by default (single-tenant, the `CLIENT` role does not exist).

```env
DELEGATION_ENABLED=true
```

Then restart the API, create a local account with the **Client** role and assign its
containers from the user's page. Model, limits and security: [delegation.md](delegation.md).

### Optional: VPN — remote backends (module)

Opt-in module that lets a backend live **outside the local network** (another site, behind
NAT), reached through a Nebula VPN that CentralDispatch runs. Off by default: when disabled,
no VPN code is loaded and no VPN container runs.

```env
VPN_ENABLED=true
```

Then configure the VPN range (default `10.88.0.0/16`) and the public endpoint in
**Settings → VPN**. The first save generates the VPN authority (its private key is stored
encrypted with `ENCRYPTION_KEY` and never returned by the API) and starts the VPN service:
CentralDispatch creates its two containers itself — no docker command to type.

- **Ports (infra, `.env`):** `VPN_LISTEN_PORT` (default `4242`) is the UDP port the VPN node
  listens on — forward it from your router/firewall to this host. `VPN_PUBLIC_PORT` (default =
  `VPN_LISTEN_PORT`) is the port the machines dial: set it only if your router maps another
  external port to the listen port.
- **Public name (Settings → VPN):** a dedicated DNS-only name (e.g. `vpn.example.com`) pointing
  at your public IP — the name only; the endpoint given to the machines is
  `<name>:VPN_PUBLIC_PORT`.
- The `vpn` container uses the host network (`NET_ADMIN`, `/dev/net/tun`); it is declared
  in the compose file — the API never creates it, it only writes its config and reloads it.
- The API mounts the host routing table read-only (`/proc/1/net/route`) to check that the
  VPN range overlaps neither your LAN nor the Docker networks.

Full flow (prerequisites, remote backend wizard, cut access, security): [vpn.md](vpn.md).

### Security-related variables

`.env.example` is the source of truth for variable names. The security-relevant ones:

| Variable | Default | Description |
|----------|---------|-------------|
| `HEALTHCHECK_BLOCK_PRIVATE_IPS` | `false` | When `true`, the backend health-check refuses targets on private/ULA ranges in addition to loopback / link-local / cloud-metadata (always blocked). Leave `false` if your backends are on a private network (the common case for a reverse proxy). |
| `KEYCLOAK_ENABLED` | `false` | Set `true` to sign in through Keycloak SSO. |
| `LOCAL_AUTH_ENABLED` | on unless Keycloak is on | Local password login. `true` keeps it next to Keycloak, `false` disables it. Read at start: check **Users** before turning a method off. |
| `TRUST_PROXY_HOPS` | `1` | Reverse-proxy hops in front of the API, used for the client IP (rate limits, lockout, audit). `1` = the UI's nginx, the shipped setup. Add one per extra proxy in front; never more than you really have. |
| `SECURE_COOKIES` | `false` | Set `true` when the UI is served over HTTPS. |

> **Startup secret guard:** in production the app **refuses to boot** if `ENCRYPTION_KEY`,
> `SESSION_SECRET`, `JWT_SECRET`, the Keycloak client secret, or the database password is
> missing, too short, or still a placeholder from `.env.example`. Generate real values
> (`openssl rand -base64 48`) — do not ship the examples. In development it warns instead.

## Local development administrator

There is no unauthenticated access, not even in development. To get an administrator on a local
development database, seed it (refused unless `NODE_ENV=development`):

```bash
docker exec traefik-manager-api npm run db:seed
```

It creates (or resets) a **local** account that signs in through the normal login page:

| Email | Password |
|---|---|
| `dev-admin@centraldispatch.local` | `CentralDispatch-dev-only-2026` |

It needs the local sign-in enabled (`LOCAL_AUTH_ENABLED`, on by default). These credentials are public by
design: **never** seed a database reachable by anyone else.

