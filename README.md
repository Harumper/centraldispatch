# CentralDispatch

**Multi-instance Traefik manager: split-DNS Let's Encrypt for LAN-only services, a live
operational canvas, per-dispatcher WAF and multi-provider ACME — from one web UI.**

![CentralDispatch canvas](img_read_me/canvas.png)

## Why

- **Split-DNS Let's Encrypt** — the pillar: a domain served only on your LAN still gets a real Let's Encrypt wildcard certificate through DNS-01, resolved internally by the bundled Technitium DNS. No port 80/443 exposure, no private CA to distribute.
- **Operational canvas** — the topology as it really is, live: node states, flow metrics per edge, live Docker stats, actionable detail windows.
- **WAF per domain** — optional ModSecurity v3 / OWASP CRS, managed on the WAF page domain by domain (domains served by a dispatcher behind the Master): its own on/off, detection or blocking mode, paranoia level 1–4 and **per-domain rule exclusions** (by path prefix), applied on that domain's host. One WAF container per dispatcher serves all its protected domains, created with the first and removed with the last; the other domains go straight to the dispatcher. The CRS image is pinned by digest; the WAF page shows the CRS / ModSecurity versions and recreates the container on the pinned image to update it.
- **Multi-provider ACME** — OVH and Cloudflare: DNS-01 through one hub credential (a zone outside its account delegates its challenge with one CNAME), or HTTP-01 per host.
- **Remote backends (optional VPN, Pro module)** — a backend can live outside your local network (another site, behind NAT): CentralDispatch runs the Nebula VPN and enrolls the machine with one command. [docs/vpn.md](docs/vpn.md)
- **Delegation (optional, Pro module)** — give a client its own containers, and only them. [docs/delegation.md](docs/delegation.md)
- **Local accounts and/or Keycloak SSO** — plus a break-glass emergency account, and a built-in Keycloak diagnostic with a prefilled setup guide.
- **Guided first run** — install-token setup wizard, guided tour, first-steps checklist.

A Master alone is enough; dispatchers add isolation and WAF. Full tour: [docs/architecture.md](docs/architecture.md).

## Quick start

No clone, no build — `setup.sh` downloads the deployment files, pulls the public images
from **ghcr.io/harumper/centraldispatch**, starts the stack and prints the install token:

```bash
curl -O https://raw.githubusercontent.com/Harumper/centraldispatch/HEAD/setup.sh
bash setup.sh
```

<sub>In a hurry (same script, not inspectable first): `curl -fsSL https://raw.githubusercontent.com/Harumper/centraldispatch/HEAD/setup.sh | bash`</sub>

It deploys `:latest` (the newest release). In production, pin a version so an upgrade is
your decision: set `IMAGE_TAG=3.0.0` in `.env`, then `docker compose -f docker-compose.prod.yml up -d`
(after `pull`) — a later release is then taken only when you change `IMAGE_TAG`.

Then open the URL it prints (`http://<host>:23001`) and paste the install token: the
setup wizard creates the first administrator, asks the ACME email and creates the first
Master. Full walkthrough (ports, DNS credential, certificates, first domain):
[docs/installation.md](docs/installation.md).

**Contributing / from source:** `git clone https://github.com/harumper/centraldispatch.git`
— see [docs/development.md](docs/development.md).

| | | |
|---|---|---|
| ![Dashboard](img_read_me/dashboard.png) | ![Domains](img_read_me/domains.png) | ![Services](img_read_me/services.png) |

## Documentation

- [Installation & first run](docs/installation.md) — prerequisites, wizard, production deployment, security checklist
- [Configuration](docs/configuration.md) — every environment variable, required vs optional
- [Authentication & users](docs/authentication.md) — local + Keycloak, roles, emergency account, security model
- [Architecture](docs/architecture.md) — Master/dispatchers, canvas, providers, full feature list
- [Monitoring](docs/monitoring.md) — Prometheus auto-discovery, live metrics, Globalping
- [Certificate engine](docs/certificate-engine.md) — `cd-certs`, switching the Master to CentralDispatch's certificates (runbook), Master HA on one machine (Pro)
- [VPN — remote backends](docs/vpn.md) — optional: backends on machines outside your local network, through a managed Nebula VPN
- [Delegation — client accounts](docs/delegation.md) — optional: give a client its own containers, and only them
- [Development](docs/development.md) — dev environment, project structure, API overview
- [Database migrations](docs/database-migrations.md) · [DynHost (OVH)](docs/dynhost-ovh.md)

**Providers, honestly:** OVH and Cloudflare are wired (ACME DNS-01 through the hub, CNAME delegation; zone
listing; DynHost for OVH); Route53, DigitalOcean and Cloudflare DynHost are roadmap —
details in [docs/architecture.md](docs/architecture.md#provider-support-honest-status).

**Security:** by default CentralDispatch is single-tenant — RBAC gates the level of action,
not the scope. With the optional [delegation](docs/delegation.md) module on, client accounts
are isolated per container and BOLA becomes the central risk. Threat model and reporting:
[SECURITY.md](SECURITY.md).

## Editions

CentralDispatch is **open core**:

| | Core | Pro modules (`ee/`) |
|---|---|---|
| **What** | everything outside the `ee` directories | VPN remote backends, per-container delegation, Master high availability |
| **License** | [GNU AGPL v3.0 or later](LICENSE) | [CentralDispatch Commercial License](ee/LICENSE) |
| **Nature** | **open source** | **source-available** — readable and modifiable for internal use, **not open source** |
| **Free use** | yes, under the AGPL terms | personal or non-commercial use, and organizations within the free-use threshold published by the licensor |
| **Above that** | — | a commercial license from the licensor — see [COMMERCIAL.md](COMMERCIAL.md) |

The core builds and runs on its own: the Pro modules live in directories named `ee`
(`backend/src/ee/`, `backend/tests/ee/`, `frontend/src/ee/`) and are loaded only when
present and enabled (`VPN_ENABLED`, `DELEGATION_ENABLED`). See [ee/README.md](ee/README.md).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Opening a pull request means accepting the [Contributor License Agreement](CLA.md): you keep the copyright of your contribution and grant the maintainer the rights needed to distribute the project, including under other terms. Please read [SECURITY.md](SECURITY.md) before touching authentication, secrets or the Docker socket, and follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Development & AI assistance

CentralDispatch was developed with AI assistance (Anthropic's Claude), under the direction and review of the maintainer: architecture, security decisions, code review and validation on real deployments are the maintainer's. See [NOTICE](NOTICE).

## License

The CentralDispatch **core** is licensed under the **GNU Affero General Public License v3.0 or later** — see [LICENSE](LICENSE). The Pro modules in the `ee` directories are not: they are source-available under the [CentralDispatch Commercial License](ee/LICENSE) (see [Editions](#editions)). For the core, in plain words: you may use, study, modify and redistribute it; if you modify it and let others use it over a network (for example as a hosted service), you must publish your modified source under the same license. Third-party components keep their own licenses, listed in [THIRD_PARTY.md](THIRD_PARTY.md).
