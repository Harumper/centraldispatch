# VPN — remote backends

(Back to the [README](../README.md).)

> **Pro module** — source-available under the [CentralDispatch Commercial License](../ee/LICENSE), not open source: free for personal or non-commercial use and within the free-use threshold; a commercial license is required above it ([Editions](../README.md#editions)).

A **backend** in CentralDispatch is a host your services point at. It can be:

- **local** — reachable from this server's network (an IP or a name on your LAN): the usual case;
- **remote (via VPN)** — a machine **outside your local network** (another site, a server
  behind NAT, a small box at a friend's place), reached through a VPN that CentralDispatch
  runs and manages for you.

There is nothing else to manage: a remote backend *is* a backend. It appears in the same
list, attaches to services the same way, and Traefik serves it exactly like a local one —
its host is simply the machine's VPN address. The VPN is how the backend is reached, not a
separate thing to look after.

The VPN is an **optional module**, off by default. When it is off, no VPN code is loaded,
no VPN container runs, and the backend wizard only offers local backends.

## How it works

The VPN is built on [Nebula](https://github.com/slackhq/nebula) (MIT, encrypted with the
Noise protocol, NAT traversal built in).

```
            Internet (UDP VPN_LISTEN_PORT, default 4242, forwarded to the CentralDispatch host)
                                     │
   ┌─────────────────────────────────┴───────────────┐        ┌──────────────────────┐
   │ CentralDispatch host                             │        │ remote machine       │
   │                                                  │  VPN   │ (other site, NAT)    │
   │  Traefik instances ──► host routing ──► nebula1 ◄├────────┤► nebula1             │
   │  API (state checks)                    (VPN node:│        │   your service :8080 │
   │                                     meeting point│        └──────────────────────┘
   │                                       + relay)   │
   └──────────────────────────────────────────────────┘
```

- One container on the CentralDispatch host (host network) is the VPN's **meeting point and
  relay**. It owns the `nebula1` interface on the host, so every Traefik instance and the API
  reach remote backends through the host routing table — nothing to change per instance.
- A remote machine **dials out** to the public endpoint over UDP. It does not need any
  inbound port: the connection between CentralDispatch and the machine is direct as soon
  as the machine reaches the endpoint.
- CentralDispatch holds the VPN **authority (CA)**, signs one certificate per remote backend,
  and gives each one a VPN address (default range `10.88.0.0/16`).

## Prerequisites

1. **Enable the module** — in `.env`: `VPN_ENABLED=true`, then start the `vpn` compose profile:

   ```bash
   docker compose -f docker-compose.prod.yml --profile vpn up -d
   ```

   The `vpn` container uses the host network with `NET_ADMIN` and `/dev/net/tun`. It is
   declared in the compose file: the API never creates it, it only writes its configuration
   and reloads it.

2. **A dedicated DNS name for the VPN endpoint** — for example `vpn.example.com`, an
   **A record pointing to your public IP, DNS only**. Do not reuse a name that goes through a
   proxy: an HTTP proxy (Cloudflare's orange cloud, for instance) does not carry UDP, and the
   machines would never reach the endpoint. If your public IP changes, keep that record up to
   date (DynHost can do it).

3. **Forward the VPN's UDP port** from your router / firewall to the CentralDispatch host.
   It is infra, in the `.env`:
   - `VPN_LISTEN_PORT` (default `4242`) — the UDP port the VPN node listens on. Change it if
     4242 is already taken on the host.
   - `VPN_PUBLIC_PORT` (default = `VPN_LISTEN_PORT`) — the port the machines dial. Set it only
     if your router maps **another** external port to the listen port (e.g. external UDP 443 →
     internal 4242).

   This is the only port the VPN needs.

4. **CentralDispatch reachable over HTTPS from the remote machine, during enrollment.** The
   machine fetches its install script and certificate from CentralDispatch's own address: the
   first **HTTPS** one among the address you are using in your browser and `FRONTEND_URL`
   (whose default is the LAN `http://` address), else the address you are using. So open
   CentralDispatch through its public HTTPS address to enroll, or set `FRONTEND_URL` to it; the
   wizard warns when the link is plain HTTP or a local address a machine outside your network
   cannot reach.

5. **On each remote machine**: Linux with systemd (amd64 or arm64), root or sudo, `curl`, and
   outbound Internet access (it downloads Nebula from GitHub and dials your endpoint over UDP).

## Configure the VPN (Settings → VPN)

- **VPN address range** — private, `/8` to `/24`, default `10.88.0.0/16`. **Check the range**
  verifies it overlaps neither your LAN nor any Docker network (the host routing table is
  read for that). `100.64.0.0/10` is refused (carrier-grade NAT, used by Tailscale).
- **Public name** — `vpn.example.com` (the dedicated name above), **without port**: the page
  shows the port next to it, read-only, from the `.env`. The endpoint given to the machines is
  always `<name>:VPN_PUBLIC_PORT` — the port is never typed, so it cannot drift from the real
  one. **Check the endpoint** verifies the name resolves to your public IP and is not proxied.
- **Activate the VPN** — generates the VPN authority (valid 5 years, its private key stored
  encrypted with `ENCRYPTION_KEY`, never returned by the API) and the CentralDispatch node,
  then starts the VPN service. The status card shows the service, the `nebula1` interface on
  the host and the authority's validity.

Once at least one remote backend exists, the **range is frozen**: its machine's certificate
carries an address of that range. Changing the public name (Settings) or a port (`.env`) stays
possible, but existing remote backends keep the old endpoint until they are created again.

## Add a remote backend

**Backends → Add backend → Remote backend (via VPN)**:

1. **Name** the backend (it is also its machine's name in the VPN).
2. CentralDispatch **creates the backend** right away (state *waiting for the machine*) and
   shows **one short command** to copy:

   ```bash
   curl -fsSL "https://cd.example.com/api/vpn/enroll?token=…" | sh
   ```

   Its link is **single-use and valid 10 minutes**. **View the script** shows exactly what the
   link serves, for inspection before you run it — it holds no secret.
3. **Run that command on the remote machine as root** (or `| sudo sh`). The script checks root,
   systemd and the architecture, downloads Nebula (pinned version, checksum verified), and only
   then fetches the machine's certificate and key — signed at that moment, served once — writes
   them under `/etc/nebula`, installs a systemd service and joins the VPN. A failed check (not
   root, wrong architecture…) does not use up the link.
4. The wizard **waits for the machine** and shows when it has joined.
5. **Optionally test a service port**: it checks that the service answers on the machine's
   VPN address.

If the link expired or the install failed, **Relaunch** gives a new link (the previous one stops
working; a certificate fetched by an earlier link is revoked when the new one is fetched).

You can leave the wizard at any time after step 2 — **Finish without waiting**: the backend
already exists, shows *VPN · waiting*, turns *VPN · connected* as soon as the machine joins,
and can be deleted from its **VPN** tab. While it waits, that tab also offers a **new
enrollment command**.

Then use the backend like any other: attach it to a service on the port the service listens
on, add a route, and Traefik serves it through the VPN.

## State of a remote backend

Badges read **LAN** for a local backend and **VPN · waiting / connected / access cut** for a
remote one. The state comes from the VPN itself: CentralDispatch checks every remote backend
about every 20 seconds and marks it unreachable as soon as its machine stops answering
through the VPN (the generic host check is not used for remote backends — it would consider
any IP reachable). After a restart of the CentralDispatch VPN node, machines re-announce
themselves within about 10 seconds.

The backend's **VPN** tab shows the state, the VPN address, the last activity and the
certificate expiry, with a **Check now** button.

## Cut access, delete

Both live in the backend's **VPN** tab.

- **Cut VPN access** — the emergency action. The machine's certificate is refused
  immediately (within about a second); the backend **stays**, marked *access cut*, and the
  services using it fail visibly. No need to detach it from its services first. This cannot
  be undone: create a new remote backend to bring the machine back.
- **Delete the backend** — revokes the machine's access first, then deletes the backend.
  It is refused while services still use it — including **archived** services, which keep
  their link until they are purged (Services → archived). Detach or purge them first, or cut
  the access if it is urgent.

A revoked certificate stays refused for good, even after the backend is deleted.

**Then remove Nebula from the machine.** A machine whose access was cut keeps trying to
connect (every attempt is refused and logged by the VPN service), so uninstall it:

```bash
sudo systemctl disable --now nebula
sudo rm -rf /etc/nebula /usr/local/bin/nebula /etc/systemd/system/nebula.service
sudo systemctl daemon-reload
```

## Security notes

- **Just-in-time enrollment.** The pasted command carries no key: only a single-use link
  (256-bit random token, 10 minutes; only its hash is stored). The public endpoint
  `/api/vpn/enroll` answers **only** for a live link — anything else (unknown, expired, used,
  revoked machine) gets the same plain 404, so there is no permanent surface — and it is
  rate-limited. The machine's key is signed when the machine fetches it and never stored.
  Serve CentralDispatch over HTTPS: that fetch carries the key.
- **The VPN authority's private key** is stored encrypted (`ENCRYPTION_KEY`), like the DNS
  credentials, and never leaves the API.
- **Isolation**: the CentralDispatch side accepts **no connection initiated by a remote
  machine** — a compromised machine cannot reach back into the CentralDispatch host, its
  Docker networks or your LAN through the VPN. A remote machine accepts connections only
  from CentralDispatch.
- **The UDP endpoint is exposed to the Internet.** Nebula answers only handshakes signed by
  your VPN authority; anything else is dropped.
- **Certificates**: the authority is valid 5 years, each remote backend's certificate 1 year.
  Renewal is not automated yet: before a certificate expires, create the remote backend again.

## Turning the module off

Set `VPN_ENABLED=false` (and stop the `vpn` profile): the VPN code is no longer loaded,
Traefik can no longer reach remote backends, and their state is no longer refreshed. They
stay listed with their **VPN** badge, but they can only be managed (cut, deleted) with the
module on — turn it back on to delete them cleanly (their certificates are revoked on
deletion).

See also: [configuration.md](configuration.md) (environment variables),
[architecture.md](architecture.md).
