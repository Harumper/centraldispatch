# Third-party components and their licenses

CentralDispatch is licensed under the GNU Affero General Public License v3.0 or later
(see [LICENSE](LICENSE)). It bundles or depends on third-party software that keeps its own
license. This file records those licenses and the few points that deserve a note.

The npm tables below are produced by `node scripts/license-tally.mjs` from the committed
`package-lock.json` files: the result depends only on the commit, not on what happens to be
installed. They count unique `name@version` entries — production, development and optional
platform binaries alike (one per OS/CPU for native packages such as lightningcss). Last
regenerated on 2026-10-10.

## npm dependencies — backend (800 packages)

| License | Packages |
|---|---|
| MIT | 617 |
| ISC | 62 |
| Apache-2.0 | 49 |
| BSD-3-Clause | 32 |
| (not recorded in the lockfile) | 10 |
| BSD-2-Clause | 9 |
| BlueOak-1.0.0 | 8 |
| Unlicense | 3 |
| (MIT OR CC0-1.0) | 2 |
| 0BSD | 2 |
| (BSD-3-Clause OR GPL-2.0) | 1 |
| CC-BY-4.0 | 1 |
| EPL-2.0 | 1 |
| MIT and ISC | 1 |
| MIT-0 | 1 |
| Python-2.0 | 1 |

## npm dependencies — frontend (494 packages)

| License | Packages |
|---|---|
| MIT | 418 |
| Apache-2.0 | 21 |
| ISC | 19 |
| MPL-2.0 | 13 |
| BSD-2-Clause | 9 |
| BSD-3-Clause | 6 |
| BlueOak-1.0.0 | 2 |
| CC0-1.0 | 2 |
| MIT-0 | 2 |
| 0BSD | 1 |
| Python-2.0 | 1 |

All of the above are permissive licenses compatible with the AGPL, with the following notes:

- **node-forge** (backend, via `acme-client`) is dual-licensed `BSD-3-Clause OR GPL-2.0`.
  CentralDispatch uses it under the **BSD-3-Clause** option.
- **lightningcss** (and its per-platform binaries) and **axe-core** (frontend) are
  **MPL-2.0**. They are build-time and test-time tools; MPL-2.0 is file-level copyleft and
  explicitly compatible with the GPL family. Nothing of theirs is modified or shipped in the
  application bundle beyond their own output.
- **elkjs** (backend, transitive through `prisma` → `@prisma/studio-core`) is **EPL-2.0**.
  It is never imported or executed by CentralDispatch: it is an asset of the Prisma Studio
  UI that the `prisma` CLI carries. Its presence in `node_modules` is mere aggregation, not
  a derivative work.
- **driver.js** (frontend, the guided tour) is **MIT**. It is loaded on demand, in its own
  chunk.
- *Not recorded in the lockfile* (backend): the `@types/*` packages and `undici-types` are
  MIT (DefinitelyTyped / their package metadata); `ssh2` is MIT (legacy `licenses` field,
  pulled by `dockerode`). `buildcheck` and `cpu-features` are optional native helpers of
  `ssh2` whose metadata records no license; they are not installed in the CentralDispatch
  images.
- `BlueOak-1.0.0`, `0BSD`, `Unlicense`, `MIT-0`, `CC0-1.0`, `Python-2.0` (argparse),
  `CC-BY-4.0` (caniuse-lite data), `MIT OR CC0-1.0` and `MIT and ISC` are permissive or
  public-domain-equivalent terms.

## Go modules — backend certificate agent (`ee/agent`, `cd-agent`)

| Module | License |
|---|---|
| `golang.org/x/crypto` (ACME client) | BSD-3-Clause |
| `github.com/coder/websocket` (agent channel) | ISC |
| Go standard library (statically linked) | BSD-3-Clause |

## Container images used by the deployment

| Image | Role | License |
|---|---|---|
| `traefik` | the managed reverse proxies | MIT |
| `postgres:16-alpine` | database | PostgreSQL License (permissive) |
| `technitium/dns-server` | bundled internal DNS (split-DNS) | GPL-3.0 — a separate service communicating over the network, not linked into CentralDispatch |
| `tecnativa/docker-socket-proxy` | filtered access to the Docker daemon | Apache-2.0 |
| `node:20-alpine`, `nginx:alpine` | build and serving base images | MIT / BSD-2-Clause |
| OWASP ModSecurity CRS (WAF, optional) | web application firewall in front of a dispatcher | Apache-2.0 |

Traefik's ACME client (lego) talks to the DNS providers; the provider APIs themselves are
services, not bundled code.

## How to regenerate the npm tables

```bash
node scripts/license-tally.mjs
```

It prints the two tables above, the entries whose lockfile record carries no license, and
a **To review** list of every license outside the permissive set. Paste the tables here
after a dependency change, and review every new entry of the *To review* list before
merging (an AGPL-incompatible license — proprietary, SSPL, a GPL-2.0-only library linked
into the application… — must not land).
