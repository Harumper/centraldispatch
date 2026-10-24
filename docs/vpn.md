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

1. **Enable the module** — in `.env`: `VPN_ENABLED=true`, then recreate the API
   (`docker compose -f docker-compose.prod.yml up -d`) and **declare the VPN service once**:

   ```bash
   docker compose -f docker-compose.prod.yml --profile vpn create vpn vpn-enroll
   ```

   `create` only creates the two containers, it never starts them: **Settings → VPN** writes their
   files and then starts and stops them for you (see below). Never use `--profile vpn up`: it would
   start the VPN node before its configuration exists.

   The VPN service is two containers declared in the compose file (profile `vpn`), with a fixed
   definition — CentralDispatch no longer creates any container with the host network, `NET_ADMIN`
   or a device itself (containment: its Docker access can then refuse those to everyone):
   - `traefik-manager-vpn` — the Nebula node (host network, `NET_ADMIN` + `DAC_READ_SEARCH` only,
     `/dev/net/tun`, read-only, image pinned by digest);
   - `traefik-manager-vpn-enroll` — a small relay on the API's image, without any capability, that
     listens **only on CentralDispatch's VPN address** (TCP 4243, never on a public interface) for the
     enrollment of new machines — see [Enrollment](#how-enrollment-works-throwaway-identity).

   **Upgrading.** The relay runs the API's image: at each deployment, run the `create` line above
   again (it recreates what changed, stopped), then `docker compose -f docker-compose.prod.yml up -d`
   — the API starts the VPN service again when it starts. An install whose VPN containers were
   created by an earlier version keeps working as is (Settings → VPN says so); to switch to the
   declared ones, once: `docker rm -f traefik-manager-vpn traefik-manager-vpn-enroll`, then the
   `create` line, then **Settings → VPN → Start** (or restart the API).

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

   This is the only port the VPN needs — **enrollment included**: CentralDispatch does not need
   to be reachable over HTTPS from the remote machine, nothing else is exposed.

4. **On each remote machine**: Linux with systemd (amd64 or arm64), root or sudo, `curl`, and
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
  then starts the VPN service (its node files are written first, then its two containers are
  created and started).
- **Start / Stop the VPN service** — brings the two containers up, or stops and removes them;
  the choice is remembered, and the API restores it at start-up (containers missing while the
  service is on → recreated). **Reload** rewrites the node's files and signals the node. The status card shows the service, the `nebula1` interface on
  the host and the authority's validity.

Once at least one remote backend exists, the **range is frozen**: its machine's certificate
carries an address of that range. Changing the public name (Settings) or a port (`.env`) stays
possible, but existing remote backends keep the old endpoint until they are created again.

## Add a remote backend

**Backends → Add backend → Remote backend (via VPN)**:

1. **Name** the backend (it is also its machine's name in the VPN).
2. CentralDispatch **creates the backend** right away (state *waiting for the machine*) and
   generates the **enrollment script** (administrators only): a POSIX `sh` script laid out in
   eight commented blocks (preflight, Nebula install, temporary identity, join, local key,
   exchange, switch, cleanup). It is **valid 10 minutes and usable once**, and it carries a
   temporary VPN identity: do not share it. Run it on the remote machine in one of these ways:

   - **Recommended — download** it (`enroll-<name>.sh`), copy it to the machine and run
     `sudo sh enroll-<name>.sh`;
   - **or paste the single encoded line** (`printf '%s' '…' | base64 -d | sudo sh`).

   Both run in their own shell: an error can never close yours. Do not paste the script itself
   into your terminal.

   **Advanced — block by block**: a separate rendering made for pasting. First open a dedicated
   root shell with `sudo -s`, then paste blocks 1 to 8 in order into *that* shell. Each block
   ends with « Block N OK »; on an `ERROR` it stops without ever closing the shell (no `exit`,
   no `set -e`): run `cd_enroll_abort`, then start again from block 1.
3. **What the script does.** It checks root, systemd,
   its tools and that it has not expired (a failed check uses nothing), installs Nebula (pinned
   version, checksum verified), joins the VPN with the temporary identity, **generates the
   machine's own key on the machine**, exchanges its *public* key for the machine's real
   certificate, then restarts Nebula on it (systemd service `nebula`).
4. The wizard shows a **10-minute countdown** and **waits for the machine**, then shows when
   it has joined.
5. **Optionally test a service port**: it checks that the service answers on the machine's
   VPN address.

If the script expired or failed, **Relaunch** generates a new one — the previous one stops
working at once.

You can leave the wizard at any time after step 2 — **Finish without waiting**: the backend
already exists, shows *VPN · waiting*, turns *VPN · connected* as soon as the machine joins,
and can be deleted from its **Advanced** tab. While it waits, its **VPN** tab shows the state of the last
script (waiting with its countdown, expired, used) and can **generate** a new one. A script is
shown only once, when it is generated: if you no longer have it, relaunch.

Then use the backend like any other: attach it to a service on the port the service listens
on, add a route, and Traefik serves it through the VPN.

## How enrollment works (throwaway identity)

```
 admin (browser)          CentralDispatch host                          remote machine
      │  generate  ──────►  API: temporary cert (10 min,
      │                     group enroll-pending, unique
      │  ◄──── script ────  pending address) + one-time code
      │
      └──── copy / paste ─────────────────────────────────────────────►  sudo sh
                                                                           │ install Nebula
            vpn (UDP 4242, public) ◄════ joins with the temporary cert ════╡
                                                                           │ keygen (LOCAL)
            vpn-enroll (10.88.0.1:4243, VPN only) ◄── public key + code ───┤
              └► API: checks code + source VPN address,
                 signs the PUBLIC key (1 year, real address),
                 revokes the temporary cert ──── real certificate ────────►│
                                                                           │ restart nebula
            vpn (UDP 4242) ◄════════ joins with its real certificate ═══════╛
```

- **Only the VPN's UDP endpoint is public.** The second step goes through the VPN itself, to
  CentralDispatch's VPN address: there is no public HTTPS endpoint for enrollment.
- **The machine's real private key never leaves the machine**: CentralDispatch only ever
  receives its public key, and signs it.
- The temporary identity can reach **one thing only**: the enrollment port on
  CentralDispatch (TCP 4243). The machines accept nothing from it, CentralDispatch nothing
  else. It is revoked as soon as it is used or replaced, and dies after 10 minutes anyway.
- The second step is accepted **once**, only with the script's one-time code **and** from the
  temporary identity's own VPN address (authenticated by the VPN's handshake). Every refusal
  gets the same answer.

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

- **Cut VPN access** — in the backend's **VPN** tab, its only destructive action: the emergency
  switch. The machine's certificate is refused
  immediately (within about a second); the backend **stays**, marked *access cut*, and the
  services using it fail visibly. No need to detach it from its services first. This cannot
  be undone: create a new remote backend to bring the machine back.
- **Delete the backend** — in the backend's **Advanced** tab, like any backend. It is blocked
  while services still use it — they are listed there, each opening its page; that includes
  **archived** services, which keep their link until they are purged (Services → archived).
  Detach or purge them first, or cut the access if it is urgent. The deletion revokes the
  machine's access, then removes the backend; **only then** a dialog shows the commands that
  remove Nebula from the machine (copy them: they are shown once — they are also below).

A revoked certificate stays refused for good, even after the backend is deleted.

**Then remove Nebula from the machine.** A machine whose access was cut or whose backend was
deleted keeps trying to connect (every attempt is refused and logged by the VPN service), so
uninstall it:

```bash
sudo systemctl disable --now nebula
sudo rm -rf /etc/nebula /usr/local/bin/nebula /etc/systemd/system/nebula.service
sudo systemctl daemon-reload
```

## Security notes

- **Enrollment** — see above: only the UDP endpoint is public, the machine's key stays on the
  machine, the temporary identity is confined to the enrollment port, single use, 10 minutes.
  Treat the script (and its encoded line) as a secret during those 10 minutes — a saved copy or
  the shell history is worthless once it is used or expired.
- **The VPN authority's private key** is stored encrypted (`ENCRYPTION_KEY`), like the DNS
  credentials, and never leaves the API.
- **Isolation**: the CentralDispatch side accepts **no connection initiated by a remote
  machine** (the only inbound rule is the enrollment port, for temporary identities) — a
  compromised machine cannot reach back into the CentralDispatch host, its Docker networks or
  your LAN through the VPN. A remote machine accepts connections only from CentralDispatch.
  No generated configuration ever opens an inbound rule to *any* host (an automated test
  enforces it).
- **The UDP endpoint is exposed to the Internet.** Nebula answers only handshakes signed by
  your VPN authority; anything else is dropped.
- **Certificates**: the authority is valid 5 years, each remote backend's certificate 1 year.
  Renewal is not automated yet: before a certificate expires, create the remote backend again.

## Threat model

| Who | What they can do | What stops them |
|-----|------------------|-----------------|
| Anyone on the Internet | Send packets to the UDP endpoint | Nebula drops every handshake not signed by your authority. No HTTP surface for enrollment. |
| Someone who gets the script **within its 10 minutes** (screen, clipboard, chat, saved file, shell history) | Join the VPN as a temporary identity; race the real machine to the second step and get a certificate for **their own** key — i.e. impersonate that backend | Single use: the real machine then fails with « already used », and the backend shows the script *used* while it never joins. **Cut access** and relaunch: the stolen certificate is revoked. Keep the script private and run it promptly. |
| A temporary identity probing the VPN range | **Learn the underlay (public) address and port of other nodes**: the meeting point answers its lookups and Nebula handshakes complete — even though every connection is then refused by the firewall | Nothing more than the address leaks (no traffic passes, verified). The identity lives 10 minutes at most, is revoked as soon as it is used or replaced, and pending addresses are never shared. Residual risk: do not rely on the secrecy of your machines' public IPs. |
| Replay of a second-step request (sniffed, repeated) | — | The code is single use (atomically), bound to one temporary identity and its VPN address; expired or replaced sessions are refused. |
| A compromised remote machine | Use its own VPN address | Nothing initiated from it is accepted by CentralDispatch or the other machines. Cut its access. |
| A compromised CentralDispatch host | Everything (it holds the authority) | Out of scope: protect the host and `ENCRYPTION_KEY`. |

## Troubleshooting enrollment

- **« Run this script as root »** — run the saved script with `sudo sh`, or paste the encoded
  line as given (it ends with `| sudo sh`). Nothing was used: run it again.
- **« Cannot reach CentralDispatch's internal VPN address »** — the machine could not join the
  VPN: check the UDP port forward and that the public name resolves to your public IP (Settings
  → VPN → *Check the endpoint*), and that the VPN service runs — Settings → VPN shows the node
  and the relay (`docker logs traefik-manager-vpn-enroll` shows `Listening on <VPN address>:4243`). Nothing was
  used: run the script again once fixed, within its 10 minutes.
- **The machine joins but enrollment never completes (no answer from the internal address)** —
  CentralDispatch's VPN node must accept the enrollment port from temporary identities. The API
  rewrites the node's configuration at start-up when it differs from what the running version
  generates (an upgrade cannot keep an older one); **Settings → VPN → Reload** forces it. Check
  `/config/config.yml` in the `vpn` container: `firewall.inbound` must hold the
  `port: 4243, proto: tcp, group: enroll-pending` rule.
- **« already used, has expired, or was replaced by a relaunch »** — relaunch in the backend's
  VPN tab and paste the new line.
- **« Checksum mismatch »** — the Nebula download was altered (proxy, interception) or
  truncated: nothing was installed; fix the network path and run again.
- **The script finished but the backend stays *waiting*** — on the machine:
  `journalctl -u nebula -n 50` (a wrong system clock makes certificates look invalid).
- **« Too many enrollments in progress »** — the pool of temporary addresses is full (up to 64
  scripts at once): wait a few minutes; expired ones are freed every minute.

## Turning the module off

First **Stop the VPN service** in Settings → VPN (its two containers are removed), then set
`VPN_ENABLED=false`: the VPN code is no longer loaded,
Traefik can no longer reach remote backends, and their state is no longer refreshed. They
stay listed with their **VPN** badge, but they can only be managed (cut, deleted) with the
module on — turn it back on to delete them cleanly (their certificates are revoked on
deletion).

See also: [configuration.md](configuration.md) (environment variables),
[architecture.md](architecture.md).
