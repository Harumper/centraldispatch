# Installation & first run

From `docker compose up` to a domain serving HTTPS. (Back to the [README](../README.md).)

## Quick Start

### Prerequisites

- Docker Engine and the Docker Compose v2 plugin (`docker compose`, not the old
  hyphenated `docker-compose`). `setup.sh` checks both and tells you what is missing.
- No clone and no build needed: the stack pulls the PUBLIC images from
  `ghcr.io/harumper/centraldispatch` (`CI_REGISTRY_IMAGE` in `.env` overrides this for a
  private registry; `IMAGE_TAG` picks `latest` or a pinned version).

### Installation (standalone setup.sh)

From any empty directory:

```bash
curl -O https://raw.githubusercontent.com/Harumper/centraldispatch/HEAD/setup.sh
bash setup.sh
```

Or, all in one (same script, without the chance to read it first):

```bash
curl -fsSL https://raw.githubusercontent.com/Harumper/centraldispatch/HEAD/setup.sh | bash
```

> **Cautious?** Use the two-command form and read `setup.sh` before running it — it is a
> single plain bash file. It only ever writes inside its own directory (plus the
> `traefik_network` Docker network).

The script:
- downloads `docker-compose.prod.yml` and `.env.example` when they are not next to it
  (inside a clone it uses the local files);
- generates the `.env` with secure random secrets (interactive, or `--auto` for the
  defaults; an existing `.env` is never overwritten without confirmation);
- pulls the public images and starts the stack;
- waits for the API and prints the **single-use install token** and the wizard URL.

> **Save the credentials it displays — they won't be shown again.**

Useful flags: `--auto` (non-interactive), `--env-only` (only generate the `.env`, don't
start anything), `--host`, `--api-port`, `--frontend-port`, `--postgres-port`,
`--dns-port`, `--dns-admin-port`. 

**Manual configuration instead of setup.sh:** download `docker-compose.prod.yml` and
`.env.example`, `cp .env.example .env`, fill the REQUIRED secrets by hand
(`POSTGRES_PASSWORD`, `JWT_SECRET`, `ENCRYPTION_KEY`, `SESSION_SECRET`,
`DNS_ADMIN_PASSWORD`), then `docker compose -f docker-compose.prod.yml up -d`.

**Contributing / from source:** `git clone https://github.com/harumper/centraldispatch.git`,
then `docker compose up -d` (the dev compose) builds the images locally and hot-reloads —
see [development.md](development.md).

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

`setup.sh` already started the stack and printed the token. To read it again:

```bash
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

![Containers](../img_read_me/containers.png)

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

Two modes, selectable per domain:

- **DNS-01 through the hub (default, wildcard)** — **Settings → Certificates**: pick the emission credential (the *hub*) and its hub zone. Every DNS-01 certificate is issued with that one credential. Domains outside that DNS account delegate their challenge with one CNAME, `_acme-challenge.<domain> → _acme-challenge.<hub zone>`, created once at their registrar. The domain wizard checks it for you.
- **HTTP-01 per host** — one certificate per sub-domain, validated on port 80, no DNS credential, when the domain is publicly reachable.

### 6. Create the first domain

**Domains → New domain**: name, instance, certificate mode (DNS-01 wildcard through the hub, recommended; HTTP-01 per host), optional DynHost. For a LAN-only domain tick *internal DNS zone*: the bundled Technitium resolves it to your Traefik's LAN IP and the TXT blocker keeps the wildcard from leaking (**Settings → DNS** holds the LAN IP and ranges). Then add a **Service** (a backend host and port) and a route.

### 7. Verify

The domain's **Certificate** tab shows the live TLS handshake, the ACME logs of its instance and the certificate state from the daily sweep. In the browser, `https://app.<your domain>` serves your service with a Let's Encrypt certificate. On the **Canvas**, the domain node turns healthy and a click on it shows its routers' live metrics.

<!-- screenshot: ../img_read_me/first-run-wizard.png — the domain wizard, issuance step (example.test data only) -->

## Production Deployment

The included GitLab CI pipeline builds Docker images and deploys via SSH:

```yaml
# .gitlab-ci.yml stages:
# 1. build  -- Build Docker images, push to registry
# 2. deploy -- Pull images on server, docker compose up
```

### Manual production deployment:

No local build needed: the compose pulls the PUBLIC images from
`ghcr.io/harumper/centraldispatch` by default (override `CI_REGISTRY_IMAGE` in `.env`
to use your own registry — e.g. images built by the included GitLab CI).

```bash
cp .env.example .env            # then fill the required secrets
docker compose -f docker-compose.prod.yml pull
docker compose -f docker-compose.prod.yml up -d

# First start only: the install token for the setup wizard
docker logs traefik-manager-api

# Upgrading a database created before versioned migrations existed:
# one-time switch required BEFORE the new image boots — see docs/database-migrations.md
```

### Upgrading (read before each deployment)

```bash
docker compose -f docker-compose.prod.yml pull
docker compose -f docker-compose.prod.yml up -d          # recreates the API on the new image
```

The API applies the pending database migrations when it starts (`prisma migrate deploy`). Two
containers run the API's image **without being managed by compose's `up`** — after a migration that
drops or renames a column, a container left on the old image fails on it:

- **`cd-certs`** (the certificate engine) is created by the **API**, not by compose, and **follows it
  automatically**: at each start the API recreates it whenever it differs from the API — a new image,
  changed settings, or both — the new container started before the old one is removed (log
  `[CertManager] cd-certs lags the API (…) — recreating it on the API's current spec`). If that fails
  (pull, Docker, a name conflict), the failure is shown on the **dashboard** and the **TLS / SSL** page —
  a red « Certificate engine (cd-certs) not in line with the API » alert with its reason and a
  **Recreate** button (administrator); the API also retries at its next start. To verify (no longer a
  required step), `docker inspect -f '{{.Image}}' cd-certs` and `traefik-manager-api` give the same
  image id.
- **The VPN relay (profile `vpn`, Pro)**, if the VPN is enabled: run
  `docker compose -f docker-compose.prod.yml --profile vpn create --force-recreate vpn vpn-enroll`
  before the `up -d` above — see [the VPN upgrade note](vpn.md#prerequisites). Never `--profile vpn up`.

### Security Checklist

- [ ] Change all default passwords in `.env`
- [ ] Set `NODE_ENV=production`
- [ ] Set `SECURE_COOKIES=true` (requires HTTPS)
- [ ] Set `CI_REGISTRY_IMAGE` (and preferably a commit SHA as `IMAGE_TAG`), then check the running image is the one you built
- [ ] Choose the login methods (`LOCAL_AUTH_ENABLED`, `KEYCLOAK_ENABLED`); never run `npm run db:seed` on this instance (it is refused outside `NODE_ENV=development` anyway)
- [ ] Create the emergency account and store its password offline
- [ ] Configure a firewall -- only expose ports 80/443 to the internet
- [ ] Set up regular database backups
- [ ] Review the RBAC permissions for your team
