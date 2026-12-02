# Certificate engine and stateless Master

How CentralDispatch issues the Master's certificates itself, how to switch a Master to them, and how to run
the Master as several replicas on one machine. (Back to the [README](../README.md).)

## Why

Traefik keeps its ACME state in `acme.json`, which several Traefik instances cannot share: a Master that
issues its own certificates cannot be replicated. CentralDispatch therefore takes issuance **out of the
Master**: it issues and renews the certificates, stores them in its database (the private key encrypted with
`ENCRYPTION_KEY`, so the usual database backup covers them) and the Master only **serves files**. A stateless
Master can be recreated or updated without losing its certificates, and replicated behind an L4 front.

Two sources, one setting per installation (`masterTlsSource`):

- **`TRAEFIK_ACME`** (default): the Master issues through its own ACME resolvers and `acme.json` — nothing
  of the engine is used.
- **`CD_FILES`**: CentralDispatch issues; the Master serves `/certs/cd/*` through `tls.yml`, its routers use
  `tls: {}`, it has no resolver, no DNS credential and no `letsencrypt` volume.

It is changed only by the guarded switch below, never by a deployment.

## How issuance works

- **DNS-01** (default): a `_acme-challenge` TXT record through the hub DNS credential. No port 80 involved.
  A zone outside the hub's account is covered by a **CNAME delegation** of its `_acme-challenge` name to the
  hub zone — the default reflex for a foreign domain.
- **HTTP-01**: the challenge reaches the Master on `:80`, which does not answer it: a dedicated router
  (`/.well-known/acme-challenge/`, highest priority) forwards it to the engine. Needed only for a foreign
  domain without delegation.

## The engine: `cd-certs`

The engine runs in its own container, **`cd-certs`** — the API's image in the `cert-manager` role, created
by the API at start-up (no compose service). It shares the API's database, `ENCRYPTION_KEY` and the
instances and certs mounts; it has **no Docker socket** and publishes no host port.

- **Renewal**: daily at 03:17 plus a 15-minute catch-up; it is the only renewer.
- **HTTP-01**: answered on its port 3100, reached by the Master through the `cd-acme-*` network.
- **Files**: writes `/certs/cd` and `tls.yml` for each Master in `CD_FILES` (reconciled every 60 s and on
  demand).
- **Health**: a heartbeat every 30 s (managed certificates, next expiry, failures, job queue); silent for
  90 s = not alive.
- **Jobs**: the API does not issue — issuance and file writes are jobs the engine runs; the API reads the
  state and follows it.
- **Follows the API**: at every start the API recreates `cd-certs` when it differs from the API (image,
  settings or both), the new container started before the old one goes. A failure is recorded and shown on
  the dashboard and the TLS / SSL page with a **Recreate** button. See
  [Upgrading](installation.md#upgrading-read-before-each-deployment).

Settings (`.env`):

| Variable | Meaning |
|---|---|
| `EXP02_WILDCARD_ISSUER` | `1` = the engine issues and renews. Off by default (the engine is inert: no schedule, no issuance). **Required before the switch** — a Master in `CD_FILES` with the issuer off is alerted at start-up and daily. |
| `CERTS_ACME_DIRECTORY` | `staging` (default), `production` (the only literal that reaches production), or the https URL of another CA. Issuing from staging where production is expected is refused. |
| `CERT_MANAGER_AUTOPROVISION` | `false` = do not create `cd-certs` (then nothing issues nor renews). |
| `CERT_ENGINE=local` | runs the engine inside the API process (tests, installations without Docker). |

## Switching the Master to CentralDispatch's certificates

The switch is available in **TLS / SSL › Settings › Master TLS source** (administrators) and as a CLI in the
API container: `node dist/cli/certsMaster.js <command>`. Both run the same guarded code.

| Command | Effect |
|---|---|
| `status` | source, issuer, ACME directory, coverage of the Master's names, engine health and drift |
| `import [--from f.json…] [--apply]` | imports the Master's `acme*.json` **without re-issuing** (dry run by default) |
| `issue-missing [--max N] [--allow-staging]` | issues what no certificate covers yet |
| `enable [--no-recreate]` | → `CD_FILES`, refused unless the preflight passes; recreates the Master |
| `disable` | → `TRAEFIK_ACME` (rollback); recreates the Master |
| `cert-manager-recreate` | replaces `cd-certs` on its current spec |

**Do not run in production before** the engine has been proven against your real DNS provider in Let's
Encrypt **staging**, and a **snapshot** of the machine has been taken. Then:

1. **Snapshot** the machine (full rollback). Set aside the Master's `acme*.json` and `traefik.yml`
   (CentralDispatch never deletes them).
2. Deploy with `EXP02_WILDCARD_ISSUER=1` and `CERTS_ACME_DIRECTORY=production` — otherwise the imported
   production certificates are neither served nor renewed. `status` must show the engine alive, no drift.
3. `status`, then `import` (dry run): check the list, the skipped entries and those in their renewal window.
4. `import --apply`, then `status`: no uncovered name left (otherwise `issue-missing`). Importing does not
   re-issue — re-issuing everything would hit the Let's Encrypt rate limits.
5. `enable`: refused while a name of the Master's perimeter is not covered or the engine is not beating.
   The Master is recreated (its static configuration loses the resolvers) — until then Traefik's own
   HTTP-01 handler would intercept the challenge path.
6. Check: every domain over HTTPS with the **right** certificate (never `TRAEFIK DEFAULT CERT`); an unknown
   SNI gets the default certificate; `GET /.well-known/acme-challenge/x` on `:80` answers `Not found` from
   the engine (`Cache-Control: no-store`, `nosniff`); `docker inspect` of the Master shows neither
   `/letsencrypt` nor `OVH_*`; `status` lists no failing renewal.

**Rollback**: `disable` — the source goes back to `TRAEFIK_ACME`, the Master is recreated with its resolvers
and the untouched `acme.json` serves again; CentralDispatch's files stay served until the new container runs,
so there is no gap. Or restore the snapshot. With Master HA active, `disable` is refused: disable HA first.

## Master HA on one machine (Pro)

Several Master replicas behind an HAProxy front, on the same machine: a Master recreate or update without
downtime, and resilience to a crashed container. It does **not** protect against the loss of the host (the
host and the edge remain single points). Part of the Pro modules (`ee/masterHa`, CentralDispatch Commercial
License); the core edition runs a single Master, unchanged.

Topology: `‹master›` (replica 1) plus `‹master›-r2…rN` — clones without host ports, same mounts, so one
dynamic configuration and one `/certs` — and `‹master›-edge` (HAProxy), the only holder of the public ports:
TCP passthrough with PROXY protocol v2, `/ping` health checks, round robin. The Masters trust the PROXY header
only from the edge's own network. A Master recreate becomes a rolling one: drain, recreate, wait for
`/ping`, back in the pool — one replica at a time.

**Requires** the Master in `CD_FILES` (stateless replicas) and no UDP entry point. In the API container:
`node dist/ee/masterHa/masterHaCli.js <command>`:

1. `status`, then `enable --replicas 2`: replicas start, the Master releases the host ports and the edge takes
   them (one short gap of a few seconds), then a rolling recreate of the Master behind the edge.
2. Check: `status` shows every replica `UP`; `docker ps` shows only `‹master›-edge` publishing the public
   ports; a domain answers over HTTPS with the right certificate; the backends see the real client IP.
3. From then on, Master recreates and updates (UI or scheduler) are rolling.
4. Back: `disable` (one short gap) — the single Master takes the host ports again.

The edge is never replaced automatically (it alone holds the public ports): a changed spec is reported as
drift (`status`), and `edge-recreate` replaces it, the new container started before the old one stops. A
replica stopped by hand (`docker kill`/`stop`) is restarted at the next deployment or API start.
