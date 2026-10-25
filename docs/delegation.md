# Delegation — client accounts per container

(Back to the [README](../README.md).)

> **Pro module** — source-available under the [CentralDispatch Commercial License](../ee/LICENSE), not open source: free for personal or non-commercial use and within the free-use threshold; a commercial license is required above it ([Editions](../README.md#editions)).

Delegation lets you give a **client** access to **its own containers** — and only to them.
A client account sees and operates the containers you assign to it, with everything they
serve, and nothing else of your infrastructure.

It is an **optional module**, off by default. Off, CentralDispatch is single-tenant exactly
as before: every account acts on everything, and the `CLIENT` role does not exist. On, the
application becomes **multi-tenant for client accounts** — see [Security](#security).

## Enable the module

In `.env`:

```env
DELEGATION_ENABLED=true
```

then restart the API (`docker compose -f docker-compose.prod.yml up -d`).

## Create a client and assign containers

1. **Users → Add user**: choose **Password (local)** and the role **Client (delegated
   containers)**. A client is always a local account (not an SSO account, for now).
2. Open the user: the section **Delegated containers** lists the containers that can be
   assigned — **dispatchers** (a container behind the Master). Tick one or more and save.
3. Saving a different set **signs the client out** (its sessions are revoked), so the new
   perimeter applies at once; a withdrawn container is no longer reachable from a session
   that was already open.

A **Master is never assignable**: it carries the traffic of every client. The grants API
refuses it (`CANNOT_GRANT_MASTER`), and a Master assigned anyway (before this rule) stays out
of reach — every client route refuses it as well.

## What a client sees and does

A client's **perimeter** is its assigned containers and what hangs below them:

- the container itself, its **WAF**, its **domains** and their **routes**;
- its **services** and **backends** — but only those used exclusively within its perimeter:
  a service with a route on another container, or a backend shared with such a service, is
  invisible to it.

| | A client can | A client cannot |
|---|---|---|
| **See** | its containers, domains, routes, services, backends; live certificates; the canvas of its sub-tree | other containers, the Master's data, settings, users, credentials, VPN, notifications |
| **Observe** | logs, live log stream, Docker stats, Traefik metrics, WAF status/logs/exclusions of its containers; the ACME log lines of **its own domains** | the Master's logs or metrics, any aggregate across clients |
| **Operate** | restart and recreate its containers; run a health check on its services | create, edit or delete anything; deploy, stop, update; fleet-wide operations |

In the UI, a client gets the **canvas** (its sub-tree, with the Master and Internet drawn as
**silhouettes** — structure only, no data, no panel) and **My perimeter** (its containers with
logs / restart / recreate, its domains with a live certificate check, its services with a
health check). Every other page sends it back to the canvas.

Two hops the Master carries for a client are measured **for that client only**: the Master →
container hop (the Master's service dedicated to that container) and the Traefik → domain hop
(the Master's routers of that domain, matched by exact name). The Internet → Master hop is the
sum of every client: it is never shown to a client.

## Scoped staff (viewer / operator)

The same grants can confine a **viewer** or an **operator**: the perimeter (which containers)
and the role (which actions) are two independent axes.

- **Users → (a viewer or operator) → « Perimeter (containers) ».** No container checked =
  **full access** (the default, shown as such): the account behaves exactly as before. Checked
  containers = **scoped** to them and their sub-tree, like a client. Never offered for an admin.
- A **scoped viewer** reads its perimeter only and changes nothing.
- A **scoped operator** creates, edits, deploys **and deletes** inside its perimeter: domains on
  its containers, their routes, the services and backends used only there, the WAF of its
  containers, deploy / start / stop / apply / update. A global operator still deletes nothing:
  the deletes are unlocked by the perimeter, on exclusive resources only.
- **Never in scope**: the Master, creating or deleting a container, a container's wiring (its
  settings, entry points, parent), users, settings, DNS and ACME credentials, raw Traefik
  configuration, global actions. Its own perimeter is admin-only.
- **Creations reference the perimeter**: a domain must sit on a granted container; a route on a
  domain in scope, linked to a service in scope. A new service (or backend) not attached yet is
  visible to its creator only, until its route attaches it. Attaching a host that a backend
  outside the perimeter already uses is refused (409) rather than shared.
- **Deletes respect exclusivity**: deleting a domain takes its routes and the services and
  backends used only by them; a service or backend shared with anything else is only detached,
  never deleted. Archiving a service still keeps it restorable.
- **Backends: by grant (operators).** A scoped operator's backends are the ones **granted** to it,
  each with a **mode** — its target perimeter, nothing else of your network:
  - **full**: it edits the backend (its host stays an IPv4 address of no other perimeter, never
    one of the CentralDispatch host's) and attaches it; ports within a range if you set one;
  - **port-scoped**: a backend shared with others — it attaches it only on the ports of its range,
    never edits nor deletes it;
  - **locked**: a backend on one of its services, read-only — no attach, no junction change, no
    detach; it can still switch its routes on and off.
  A backend not granted is invisible (as if missing). **Creating a new backend host** is off by
  default (admin-only); turned on for an operator, the hosts it creates are granted **full** to
  it. Upgrading keeps every access: each backend an operator saw before is granted **full**.
  A viewer and a client keep the rule above (backends used only in their perimeter).
- A scoped account stays an **operator at most**, whatever Keycloak says (an IdP admin role
  never lifts a perimeter). Promoting it to admin drops its perimeter; any perimeter change
  signs it out. Its navigation shows its content pages only (containers, domains, WAF,
  services, backends, documentation).

## Security

With the module on, the central risk becomes **broken object-level authorization** (one
client reaching another's objects). The model that addresses it:

- **Server-side only.** Every filter runs in the API; the client UI only hides what makes no
  sense — it protects nothing.
- **Fail-closed gate.** A client session reaches only an explicit allow-list of endpoints;
  any other route — including a future one — is refused. A test enumerates every registered
  route and fails if one is neither allow-listed nor explicitly refused.
- **One perimeter helper.** Every opened endpoint filters through the same helper; an object
  outside the perimeter answers **404**, exactly like a missing one (no existence oracle).
- **Checks before actions.** Operations run their perimeter guard before any Docker call;
  a test checks the guard comes first in each route's handler chain.
- **No aggregation.** The Master is never readable or operable by a client; the ACME log lines
  shown to a client are strictly those of its own domain (a line naming any domain outside its
  perimeter is dropped).
- **Tested with two clients** against a real database, per surface: reads, observation,
  operations (no Docker call on a refusal) — and for scoped staff: reads, writes, creations,
  deletes and the exclusive cascade. Every route is classified by the capability it needs
  (read / write / deploy / delete) or refused; an unclassified route stays closed.

Details and the reporting policy: [SECURITY.md](../SECURITY.md).

## Limits

- Staff are scoped **per container**, not per domain; an admin is never scoped. A viewer or
  operator without a perimeter keeps global access.
- Client accounts are local accounts only (no Keycloak client role yet).
- A client cannot create or delete anything; ask an admin.
- After **Recreate**, a client gets a confirmation but not the live progress window.
