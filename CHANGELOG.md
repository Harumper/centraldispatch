# Changelog

All notable changes to CentralDispatch are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

## [3.0.1] - 2026-12-02

Security release — upgrade from 3.0.0 as usual (no migration, no setting).

### Security
- **Snapshot extraction hardened** (snapshot upload, `backup:write`): an archive is read through a guard that refuses — before anything is written — symbolic and hard links, every non-regular entry (device, FIFO…), absolute paths, `..` segments and any path resolving outside the extraction directory; the extracted tree is then re-checked (no link, every real path inside it). A v3 snapshot only ever holds regular files, so legitimate snapshots are unaffected. An archive hitting the entry or size limit, or carrying an unsafe path, is now rejected instead of leaving the read hanging.
- **`tar` 8.0.2**: fixes 16 high advisories (extraction escapes through symlinks and hard links, PAX header injection, crashes and resource exhaustion — GHSA-25mm-r35j-6hgm, GHSA-mhqm-9wj8-w7r4 and related); 7.x has no fix.
- **Node.js 22** base for the images and the CI (Node 20 is end-of-life since April 2026; `tar` 8 requires Node 22).

## [3.0.0] - 2026-11-20

**Breaking release** — the backend certificate agent, multi-host Master HA, backend TLS termination (passthrough) and per-domain direct issuance are removed (see *Removed*), with database migrations that drop their tables and columns. Before upgrading, read [Upgrading](docs/installation.md#upgrading-read-before-each-deployment): the API applies the migrations at start, and `cd-certs` and the `vpn` profile containers must run the new image.

### Added
- **TLS / SSL (the TLS home, skeleton)**: the Certificates page becomes « TLS / SSL », domain-first. « By domain » (default) lists each domain with its served certificate and expiry, where the public TLS ends (axis A), its WAF and its weakest backend posture (axis B), filterable; a domain opens a read-only view of its whole TLS story — certificates, termination, WAF, services and their posture — each block linking to the page that manages it. « Certificates » is the inventory, unchanged (`?state=` deep links open it). No API change.
- **TLS / SSL manages TLS**: a domain's view now edits its axis A — which certificate (type, ACME mode, issuance, wildcard SANs) and where TLS ends (Master / Dispatcher, admin-only, refused under a WAF) — and acts on its certificates (live re-check, « Renew » on the inventory certificates covering it, ACME logs), all through the existing routes and their guards. A « Settings » view holds the TLS settings (emission, engine, the Master's TLS source, monitoring — Settings → Certificates' own views). A covering certificate failing its renewal shows the domain's certificate as failing. The WAF and the backends' posture stay shown with a link to their pages. One management surface: Settings → Certificates (and its sub-sections, `?tab=certificates`, the old anchors) now leads to the TLS home's « Settings » view, and the domain's Certificate tab only consults (configuration, served certificate, TLS transit) with « Manage in TLS / SSL ». A domain with no certificate served says its issuance is automatic (about 15 min) — there is no « issue » action. The domain's TLS view is a tabbed page (Certificates · Termination · Transit · WAF · Backends); the TLS transit moved there, and every certificate link (canvas lock and alert, posture badge, dashboard, certificate detail, route and header badges, domain popover) leads to the TLS home. The domain page's General save no longer writes the certificate fields, and the domain list badges take the certificate lock's tone.
- **Posture recommender** (axis B, core): from the MEASURED backend probe, each service proposes the safest reachable posture (verified on the public roots, or with a private CA / pinned certificate, on the name the probe saw) or flags what was seen — a « verified » claim the probe does not confirm, no TLS, a port also answering in clear, a backend certificate expiring or expired. Only upward or a flag, never a downgrade, never applied automatically: « Fix… » pre-fills the strict verification form, whose route re-probes before writing (409 unless confirmed); a stale measure asks for a re-probe first. A chip next to the posture badge and a « Recommendations » entry in the Services posture filter.
- Publication files: `NOTICE` (AI-assistance disclosure), `CLA.md`, `THIRD_PARTY.md` (dependency licenses), `CODE_OF_CONDUCT.md`, `.github` issue/PR templates, SPDX headers on every source file, `license` field in both `package.json`
- README: first-run walkthrough, honest provider status, operational canvas and real-time sections
- Multi-provider DNS credentials (OVH + Cloudflare): per-provider ACME injection and resolvers, DNS-01 through the hub credential (CNAME delegation for a zone outside its account) or HTTP-01 per host
- Live operational canvas (states, container stats, Traefik flow metrics, draggable windows with leader lines), real-time topology events over SSE
- **Backend TLS posture**: a posture badge and filter per service (the weakest path), a backend TLS probe (SSRF-guarded, scheduled for stale results, re-probe button), and real strict bridging — a server name decoupled from the host plus a trust anchor (private CA or pinned certificate), probe-checked before it is applied.

### Changed
- **Atomic switch off « skip verification »** (`PUT /services/:id/tls-verification` with `skipVerifyOff: true`): turns `insecureSkipVerify` off and sets the strict name / anchor in one transaction — one reconciliation, no window where Traefik refuses the route. Stricter than the default branch: the probe must CONFIRM the target verification on every https junction; a failure (409 `STRICT_VERIFY_FAILS`, `noOverride`) or an unreachable backend (409 `SKIP_VERIFY_OFF_UNREACHABLE`) is refused even when confirmed, nothing is written and skip-verify stays on. The strict form and the posture recommender use it; « just untick » stays in the General tab.
- **WAF quick controls on the overview**: each domain line of the WAF overview sets its WAF, laid out in the overview's columns (toggle under WAF, mode and level as the former dropdowns under MODE / LEVEL, Save under ACTIONS — the pre-per-domain grid, in rem); the dispatcher's Domains tab uses the same line (amber switch, dropdowns, plus its exclusions column) under a column header, with a compact note instead of the full-width help — a choice selects, « Save » applies once (one hot reload); the exclusions stay in the drill-in. Leaving with unsaved edits asks first.
- **Editions: open core.** The core stays open source (AGPL-3.0-or-later); the Pro modules (VPN remote backends, per-container delegation) move to the `ee` directories, source-available under the CentralDispatch Commercial License (`ee/LICENSE`): free for personal or non-commercial use and within the free-use threshold, commercial license above it. The core builds and runs without them.
- **License: relicensed from MIT to AGPL-3.0-or-later** (sole author). Contributions now go through the CLA (`CLA.md`, accepted by opening a PR).
- **WAF hot reload**: a domain's WAF setting change no longer recreates its dispatcher's WAF container (which dropped every connection of every domain behind it). The candidate rules are pre-tested (`nginx -t`) in a throwaway twin of the running WAF, swapped atomically, then applied by a graceful NGINX reload (SIGHUP through the Docker API, proven by new worker processes) — same container, no dropped connection. Fail-closed: a refused candidate (409 `WAF_CONFIG_INVALID`) or a failed reload (500 `WAF_RELOAD_FAILED`) applies nothing, the previous rules keep serving and the change is reverted. The rules now live in a directory bound on the CRS plugins hook (a file bind would pin the inode); an existing WAF container is recreated once into this layout at its first change, and the response says so. The lifecycle (first protected domain, last one, image update) is still a recreation.
- **WAF per domain**: each domain has its own WAF (on/off, mode, paranoia level, path exclusions), applied by host in its dispatcher's single WAF container, which now follows the domains (created with the first protected one, removed with the last). Domains without WAF go straight to the dispatcher. A new domain WAF starts in detection mode at level 1; existing ones inherited their dispatcher's settings unchanged (migration). The dispatcher-level WAF settings API answers 409 `WAF_PER_DOMAIN`. The WAF is managed on the dispatcher's WAF page (Domains tab: one editable row per domain); the domain page only shows its WAF status and links there.

### Fixed
- **`cd-certs` follows the API on every deployment**: at start the API recreates the certificate engine whenever it differs from the API — image, settings or both (all derive from the API's container) — instead of recreating a pure image change only: a release that changed the engine's spec template left `cd-certs` on the previous image, merely reported (seen deploying 3.0.0). A leftover `cd-certs-next` from an interrupted recreate is removed first; `APP_VERSION` no longer enters the spec.
- **A certificate engine in trouble is visible**: a failure to bring `cd-certs` in line with the API (pull, Docker, name conflict) is recorded — it used to be a log line only — and, like an engine without heartbeat, shown as an alert on the dashboard and the TLS / SSL page with its reason and a **Recreate** button, not only under Settings.
- **Upgrading notes**: [Upgrading](docs/installation.md#upgrading-read-before-each-deployment) says `cd-certs` follows the API by itself — `docker inspect` is a check, not a step — and what to do when the alert shows.
- **The AGPL license text ships in the images**: the `api` and `ui` images carried only the Pro modules' license (`LICENSE.ee`); the root `LICENSE` (AGPL-3.0-or-later) is now beside it in `/usr/share/licenses/centraldispatch/`, and an image build without it fails.
- **WAF updates were impossible**: the image is now the upstream OWASP CRS image pinned by digest (no floating tag, no custom build); the WAF page shows the CRS / ModSecurity versions and its Update action recreates the container on the pinned image (pull first — a failed pull never removes the running WAF). The CI no longer runs a `docker restart` that changed nothing
- **No silent neutralizations**: enabling a WAF on a dispatcher that terminates domains itself, reassigning a dispatcher-terminated domain to an ineligible instance, or a CENTRAL custody without a dispatcher termination are now refused (a data migration cleans up existing inconsistent rows)
- **An unreachable host is not a certificate problem**: the certificate sweep records `UNREACHABLE` apart from TLS errors, the dashboard counts it separately with its cause, and an outage never sends certificate alerts
- **TLS transit view**: a backend no public CA can name (IP, single label, local suffix) is shown as unverifiable, never verified; "verified" now says it means the public roots, deduced from the configuration. The skip-verification checkbox is only offered for https backends

### Removed
- **Backend certificate agent (`cd-agent`) and multi-host Master HA** (Pro): no agent installs certificates on backends any more, and no standby host mirrors a Master from another machine. One-machine Master HA (replicas behind the HAProxy edge) is unchanged. Gone with them: the `/api/agent` API and the agent's mTLS port (4245), the standby hosts' revocation, the `AGENT_*` settings, the `agent_releases` volume and the Go code and CI jobs. Their database tables (`agent_deployments`, `agent_registrations`, `agent_pki`, `ha_standby_hosts`) are dropped by migration `20261115000000_drop_agent_tables`; the machine identities and their perimeters (`CertConsumer`, `CertConsumerDomain`, empty, without any reader) follow in `20261118000000_drop_cert_consumers` — the `consumerId` columns of the certificate tables stay.
- **Backend TLS termination (passthrough)**: CentralDispatch ends the public TLS at the Master or at the Dispatcher, nowhere else — the « Backend » target of the domain's termination goes (UI, `/api/domains/:id/passthrough`, its guard and its SNI generation), and the `Route.tlsPassthrough` column is dropped by migration `20261116000000_drop_route_tls_passthrough`. The generated configuration of Master- and Dispatcher-terminated domains is unchanged. **Direct issuance** goes too: every DNS-01 certificate is issued through the hub credential (CNAME delegation for a zone outside its account); the per-domain `Domain.acmeCredentialId` column is dropped by migration `20261117000000_drop_domain_acme_credential`, which refuses to run while a domain still carries its own credential.

### Security
- **`effect` 3.22.5** (GHSA-7589-6fvf-x4pw, high — ReDoS in `Schema.TemplateLiteral`): pulled in by Prisma's `@prisma/config`, which pins 3.20.0 even in its latest release; forced by an npm override until Prisma moves.

---

## [2.1.0] - 2026-04-13

### Added
- **DataView component** -- unified list/grid toggle for all 7 list pages with consistent layout, search, filters, skeletons, and empty states
- **DataViewListItem / DataViewGridItem** -- shared card components enforcing pixel-perfect CSS uniformity
- **DataViewGroup** -- collapsible accordion for grouped data (Services by domain)
- **DataViewActions** -- quick action buttons on list items (deploy, health check, sync, logs)
- **DataViewIcon** -- standardized icon box component
- Full-page creation forms replacing all modals: `/notifications/new`, `/users/new`, `/ovh/new`
- Full-page user detail: `/users/:id` with inline editing and approval workflow
- `useFormDraft` hook with `sensitiveFields` option to exclude secrets from sessionStorage
- `useFocusTrap` hook for accessible modal focus management
- Skip-to-content link and ARIA attributes for accessibility
- `eslint-plugin-jsx-a11y` for accessibility linting
- Backend unit tests: encryption (7 tests) + password hashing (6 tests)
- Frontend unit tests: formatDate, Gate, ErrorBoundary, useFormDraft, useUnsavedChanges (26 tests)
- Skeleton loading components for all list pages
- i18n filter keys (`common:filters.*`) for proper French translations

### Changed
- **All 7 list pages** migrated to DataView with uniform header, toolbar, and card design
- Services page: domain grouping via `groupBy` prop instead of custom ServiceGroup component
- Containers page: flat list with role/status filters instead of custom TraefikTab
- Users page: card-based layout instead of table
- Sidebar: sticky with `h-screen`, condensed nav items
- Canvas page: lazy-loaded (reduces initial bundle by ~200KB)
- All node components already wrapped in `React.memo`

### Removed
- `ChannelModal.tsx` -- replaced by `/notifications/new` page
- `UserModal.tsx` -- replaced by `/users/new` + `/users/:id` pages
- `ApprovalModal.tsx` -- replaced by approval banner in `/users/:id`
- `TraefikTab.tsx` -- replaced by DataView + InstanceListItem/GridItem
- `ServiceCard.tsx` -- replaced by ServiceListItem/GridItem
- `ServiceGroup.tsx` -- replaced by DataView groupBy
- `DomainCard.tsx` -- replaced by DomainListItem/GridItem
- `SkeletonCardGrid`, `SkeletonTable`, `SkeletonDetailHeader` -- replaced by DataView inline skeletons
- Old mongoose test files from pre-Prisma era

### Security
- `useFormDraft`: secrets (API keys, passwords) excluded from sessionStorage
- `devModeAuth`: blocked in production even without Keycloak
- `certUtils`: `exec()` replaced by `execFile()` to prevent shell injection
- Emergency login: dedicated rate limiter (3 attempts / 15 min)
- `ENCRYPTION_KEY` validated at startup in production
- `localStorage` theme validated against allowlist before DOM injection

---

## [2.0.0] - 2026-04-13

### Changed
- **Major dependency migration** (all packages updated to latest):
  - TypeScript 5.9 -> 6.0
  - React 18 -> 19, react-router-dom 6 -> 7
  - Vite 5 -> 8, @vitejs/plugin-react 4 -> 6
  - TailwindCSS 3 -> 4 (CSS-first config with `@theme`)
  - Zustand 4 -> 5
  - ESLint 8 -> 9 (flat config)
  - Express 4 -> 5
  - Prisma 5 -> 7 (client engine + @prisma/adapter-pg)
  - openid-client 5 -> 6 (functional API rewrite)
  - Helmet 7 -> 8
  - bcryptjs 2 -> 3, dotenv 16 -> 17, uuid 9 -> 13
  - node-cron 3 -> 4, jest 29 -> 30, supertest 6 -> 7

### Fixed
- Prisma 7: `prisma.config.ts` with `datasource.url` (plain string, not async)
- Prisma 7: `@prisma/adapter-pg` for client engine mode
- Prisma 7: all `new PrismaClient()` calls replaced with shared instance
- Prisma 7: `--skip-generate` flag removed from entrypoint
- Prisma 7: `JsonValue` import path updated
- Vite 8: `manualChunks` converted from object to function (Rolldown)
- React 19: `RefObject<T | null>` type updates
- TailwindCSS 4: `@import "tailwindcss"` + `@theme` block
- ESLint 9: flat config with `globals` package
- node-cron 4: `ScheduledTask` type fix

---

## [1.0.0] - 2026-02-01

### Added
- Initial release
- Full TypeScript migration (backend + frontend, strict mode)
- Multi-Traefik instance management (Master + Dispatchers)
- Visual canvas with React Flow and ELK.js layout
- Domain management with OVH DNS integration
- Service and route management with health checks
- Certificate management (Let's Encrypt ACME + mkcert)
- DynHost dynamic DNS
- Docker container orchestration via Dockerode
- Notification channels (Email, Discord, Signal)
- User management with Keycloak SSO
- WAF integration (ModSecurity + OWASP CRS)
- Container update detection and management
- Prometheus metrics endpoint
- i18n (English + French)
- Dark/dim/light themes
- GitLab CI/CD pipeline
- 300-line ESLint file limit
