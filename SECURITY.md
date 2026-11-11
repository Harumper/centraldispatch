# Security Policy

## Supported Versions

| Version | Supported          |
|---------|--------------------|
| 2.x     | Yes                |
| 1.x     | No                 |

## Reporting a Vulnerability

If you discover a security vulnerability in CentralDispatch, please report it responsibly.

**Do NOT open a public GitHub issue for security vulnerabilities.**

Use GitHub's **private** channel: *Private Vulnerability Reporting* (**Security → Report a
vulnerability** on the repository). It keeps the exchange private and tracked.

> Maintainer note: enable it in **Settings → Security → Private vulnerability reporting**
> before the first public release. Until it is, open a Discussion asking for a private
> contact — never post details publicly.

A good report contains:
- a description of the vulnerability and the component involved;
- steps to reproduce (a minimal configuration if possible);
- the potential impact, and whether an authenticated account is required;
- a suggested fix, if you have one.

We will acknowledge your report within 48 hours and aim to provide a fix within 7 days for
critical issues, with coordinated disclosure once a fixed release is available.

## Security model and scope

The model depends on one switch, `DELEGATION_ENABLED`:

- **off (default): single-tenant** — described right below;
- **on: multi-tenant for client accounts** — see [Delegation](#delegation-multi-tenant-client-accounts).

### Single-tenant (delegation off)

**CentralDispatch is single-tenant. There is no per-user isolation.**

Every authenticated user acts on the **entire** set of managed Traefik instances,
domains, services and containers. There is no multi-tenancy and no resource
partitioning between accounts — one user cannot be scoped to "their own" subset.

- **RBAC gates the *level* of action, not the *scope*.** The `viewer` / `operator`
  / `admin` roles decide *what kind* of operation a user may perform (read, write,
  deploy, delete), but every role that can read sees **all** resources, and every
  role that can write acts on **all** of them. There is no "who can see/touch which
  instance" boundary.
- **Deployer implication:** only grant accounts to people you trust with the whole
  managed infrastructure. Do **not** expose CentralDispatch as a partitioned
  multi-user service where different users are meant to be isolated from each other.

Known limitations that follow from this single-tenant model (by design, not bugs):

- **Route priority is freely settable.** A user with `routes:write` can set a route's
  priority arbitrarily, which can shadow another route's matching rule. There is no
  cross-user protection because there is no cross-user boundary.
- **No domain-ownership proof.** Declaring a domain/route does not require proving
  control of that domain. This is acceptable for a trusted single-tenant operator set,
  but would be unsafe if the app were exposed as a multi-tenant service.

Treat the whole application as a privileged infrastructure-management tool for a
trusted team, behind your own network controls (see the deployment checklist in the
README).

### Delegation (multi-tenant client accounts)

With `DELEGATION_ENABLED=true`, an admin can create **client** accounts (role `CLIENT`, local
accounts only) and grant each one a set of containers. A client's perimeter is its granted
containers and their sub-tree: WAF, domains, routes, and the services/backends used
**exclusively** within that perimeter (anything shared with another perimeter is invisible).
From then on, **broken object-level authorization (BOLA) is the central risk**: one client
reaching another client's objects, or the operator's infrastructure.

How it is enforced:

- **Server-side filtering only.** The client UI hides what makes no sense; it protects nothing.
- **Fail-closed gate**, mounted before every API route: a client session reaches only an
  explicit allow-list (personal endpoints, scoped reads, observation of its containers,
  restart / recreate / health check). Everything else — including any future route — is
  refused. A route-inventory test fails if a registered route is neither allow-listed nor
  explicitly refused.
- **One perimeter helper** for every opened endpoint; out-of-scope objects answer **404**,
  identical to a missing object (no existence oracle). Query parameters can only narrow the
  perimeter, never widen it.
- **Guards run before actions**: an out-of-scope or Master target is refused before any
  Docker call (the inventory test checks each operation's guard comes first).
- **Masters are never delegable** — refused by the grants API (source) and by every client
  route (usage). A Master aggregates every client's traffic.
- **No cross-client aggregation**: no Master logs or metrics; a client's ACME log lines are
  strictly those of its own domain (lines naming a domain outside its perimeter are dropped);
  Master hop metrics are computed server-side over that client's own series, by exact name.
- **Grant changes revoke the client's sessions.**
- Covered by BOLA matrices with two clients against a real database (reads, observation,
  operations — including "no Docker call on refusal").

**Scoped staff.** The same grants can confine a viewer or an operator (empty perimeter =
global access, unchanged). The same gate applies with a role-dependent allow-list — a scoped
viewer reads its perimeter only; a scoped operator also creates, edits, deploys and deletes
there — and every route is classified by the capability it needs, an unclassified one staying
closed. Mutations run their perimeter guard first (on the `:id`, and on what a creation
references); deletes and their cascade touch only resources exclusive to the perimeter
(shared ones are detached, never deleted). A scoped account is capped at operator whatever
Keycloak says; admins are never scoped; containers, the Master, users, settings and
credentials stay admin concerns. Unscoped staff keep the single-tenant limitations above.

**Reporting:** any way for a client or scoped account to read, observe, change or delete an
object outside its perimeter is a **critical** vulnerability — report it as described above. See
[docs/delegation.md](docs/delegation.md) for the model as an operator sees it.

## Security Considerations

### Authentication

- **Production**: Enable Keycloak SSO (`KEYCLOAK_ENABLED=true`) as the real auth backend.
- **No unauthenticated access.** Every protected route requires a real session — there is no
  auto-login or admin bypass, in any environment. Local development signs in with a seeded dev
  administrator (`npm run db:seed`, refused unless `NODE_ENV=development`; credentials in
  `docs/configuration.md`, public by design — never seed a database others can reach).
- **Startup secret guard.** In production the app **refuses to boot** (non-zero exit)
  if a critical secret (`ENCRYPTION_KEY`, `SESSION_SECRET`, `JWT_SECRET`, the Keycloak
  client secret, or the database password) is missing, too short, or still set to a
  known example/default value from `.env.example`. In development it warns instead of
  aborting. Secret values are never logged — only the offending variable name.
  Generate real values (e.g. `openssl rand -base64 48`) before deploying.
- **Emergency Access**: A break-glass admin login is available for when SSO is down. It is rate-limited (3 attempts / 15 min), time-limited (4 hours), and triggers notifications on all channels.

### Encryption

- Sensitive data (OVH API keys, SMTP passwords, Discord webhooks) is encrypted at rest using AES-256-GCM with per-record random salts.
- The `ENCRYPTION_KEY` environment variable must be set in production. The application will refuse to start without it.

### Sessions

- Sessions are stored in PostgreSQL via `connect-pg-simple`.
- Session cookies use `httpOnly`, `sameSite: lax`, and optionally `secure` (when `SECURE_COOKIES=true`).
- Sessions expire after 2 hours of inactivity.

### API Security

- All API routes require authentication via `devModeAuth` middleware.
- Write operations require role-based permissions (`requirePermission`).
- Global rate limiting: 200 requests / 15 minutes per IP.
- Auth endpoints: 10 requests / 15 minutes per IP.
- Emergency login: 3 requests / 15 minutes per IP.
- CORS is restricted to the configured `FRONTEND_URL`.

### Docker Socket

CentralDispatch manages Traefik containers through Docker, which grants significant privileges. The API never holds the
socket; in the shipped compose files its Docker calls go through two layers:

- **API → Docker guard → socket proxy → socket.** The API runs as uid 2000 (never root) and reaches only the **Docker
  guard** (`dockerguard`, the API's image, non-root, no capability, no socket). The guard alone reaches the
  Tecnativa socket proxy, on a network no other container shares; the proxy alone holds the socket.
- **What the guard accepts** is derived from what CentralDispatch really does: the Docker endpoints it calls (no
  archive, update, commit, attach, build, volumes…); created containers that are non-root, without device, host
  namespace, `container:` sharing, weakened security profile or capability beyond `NET_BIND_SERVICE`, mounting only
  under the instances volume / certificates directory (each path component checked for symlinks); exec only into
  Traefik instances, as non-root, with CentralDispatch's own commands; app-owned networks only; never a container on
  the guard's private networks, never the socket proxy connected elsewhere.
- **The socket proxy's own filter** (`traefik-manager-docker-proxy`, `tecnativa/docker-socket-proxy`), the layer that
  always refuses, whatever the guard's mode: it answers only the API sections CentralDispatch uses — containers, images,
  networks, exec, info, ping, with `POST` allowed — and refuses volumes, build, commit, configs, plugins, services,
  session, swarm, system and tasks. It is read-only (tmpfs for `/run` and `/tmp`) and sits on a network shared with the
  guard alone. The socket is mounted `:ro`, which does not restrict the Docker API: the filter is the section list.
  Its section list and the guard's endpoint list are kept in sync with the calls dockerode really makes.
- **Mode.** `DOCKER_GUARD_MODE=audit` (default) journals what it would refuse (`docker logs traefik-manager-docker-guard`)
  without blocking; `enforce` refuses it (403). Switch to `enforce` after reading the audit journal of your deployment.
- The VPN containers (host network, `NET_ADMIN`) are declared in the compose file (profile `vpn`), never created by the
  API — see [docs/vpn.md](docs/vpn.md).
- Only expose the management UI on trusted networks.

### Dependencies

Production-runtime dependency vulnerabilities are fixed promptly via patched
versions or `overrides` (see the `fix(deps)` git history). Prisma 7 client
engine mode uses `@prisma/adapter-pg` (no binary downloads).

CI runs a strict dependency audit on the backend at the **high** level:

```bash
cd backend && npm run audit:ci   # better-npm-audit audit -l high
```

Any new advisory at `high` or above fails the build. A narrow set of advisories
is explicitly accepted in [`backend/.nsprc`](backend/.nsprc), each with an
**expiry date** (not a lowered threshold): once the expiry passes, the advisory
stops being ignored and the build fails until it is re-triaged or fixed upstream.

`backend/.nsprc` is **empty**: no advisory at `high` or above is accepted today. Re-reviewed on **2026-11-11**
(`npm audit`, backend: 0 high, 0 critical). The former dev-only exceptions (`hono` and the Prisma 7 dev-server chain,
`js-yaml` 3 of the jest coverage chain, `esbuild`) are no longer reported by the audit.

#### Known advisories below the gate (moderate, production runtime, exposure analysed)

These packages ARE loaded by the production server. They are below the CI gate (`high`), so `.nsprc` does not list
them; each entry says why the vulnerable path is not reachable and what lifts it.

| Package | Sev | Advisory | Why not reachable | Lift condition |
|---|---|---|---|---|
| `qs` 6.16.0 (pinned by `overrides`; Express, body-parser) | moderate | GHSA-6pq8-jhm2-2vcw | Only `qs.stringify` with `arrayFormat: 'comma'` throws. Express and body-parser only **parse** query strings and bodies; no CentralDispatch code imports `qs`. | Bump the `qs` override (fixed releases exist after 6.16.0) in a dependency pass. |
| `node-forge` 1.4.2 (pulled by `acme-client` 5) | moderate | GHSA-w4xr-hqv8-ch44, GHSA-j8rw-jp99-435v, GHSA-6cv4-p8m7-4r25, GHSA-6889-vf6x-f3g5 (low) | The advisories hit forge's TLS client, its `forge.http` header parsing and Ed25519 verification. `acme-client` uses forge only for keys, CSRs, PEM / ASN.1 and certificate reading; it talks to the ACME server through Node's own HTTPS. | Bump to node-forge 1.4.3 (override) in a dependency pass. |

The last advisory accepted in `.nsprc` — `node-forge` 1.4.0, GHSA-86w9-cpqp-85rv — was lifted on 2026-11-02 (node-forge
1.4.2).

## Security Headers

The application sets security headers via Helmet:

- `Content-Security-Policy`
- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: SAMEORIGIN`
- `Strict-Transport-Security` (when HTTPS is enabled)
- `X-DNS-Prefetch-Control: off`
- `Referrer-Policy: no-referrer`
