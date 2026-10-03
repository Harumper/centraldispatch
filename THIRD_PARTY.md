# Third-party components and their licenses

CentralDispatch is licensed under the GNU Affero General Public License v3.0 or later
(see [LICENSE](LICENSE)). It bundles or depends on third-party software that keeps its own
license. This file records those licenses and the few points that deserve a note. It was
generated from the installed `node_modules` of each application on 2026-10-02; regenerate it
after a dependency bump (method at the end).

## npm dependencies — backend (702 packages, production + development)

| License | Packages |
|---|---|
| MIT | 547 |
| ISC | 53 |
| Apache-2.0 | 43 |
| BSD-3-Clause | 32 |
| BSD-2-Clause | 9 |
| BlueOak-1.0.0 | 7 |
| Unlicense | 3 |
| Python-2.0 | 1 |
| MIT and ISC | 1 |
| (MIT OR CC0-1.0) | 1 |
| CC-BY-4.0 | 1 |
| EPL-2.0 | 1 |
| (BSD-3-Clause OR GPL-2.0) | 1 |
| MIT-0 | 1 |
| 0BSD | 1 |

## npm dependencies — frontend (443 packages, production + development)

| License | Packages |
|---|---|
| MIT | 382 |
| Apache-2.0 | 17 |
| ISC | 17 |
| BSD-2-Clause | 9 |
| BSD-3-Clause | 6 |
| MPL-2.0 | 4 |
| MIT-0 | 2 |
| BlueOak-1.0.0 | 2 |
| CC0-1.0 | 2 |
| Python-2.0 | 1 |
| 0BSD | 1 |

All of the above are permissive licenses compatible with the AGPL, with the following notes:

- **node-forge** (backend, via `acme-client`) is dual-licensed `BSD-3-Clause OR GPL-2.0`.
  CentralDispatch uses it under the **BSD-3-Clause** option.
- **lightningcss** and **axe-core** (frontend) are **MPL-2.0**. They are build-time and
  test-time tools; MPL-2.0 is file-level copyleft and explicitly compatible with the GPL
  family. Nothing of theirs is modified or shipped in the application bundle beyond their
  own output.
- **elkjs** (backend, transitive through `prisma` → `@prisma/studio-core`) is **EPL-2.0**.
  It is never imported or executed by CentralDispatch: it is an asset of the Prisma Studio
  UI that the `prisma` CLI carries. Its presence in `node_modules` is mere aggregation, not
  a derivative work.
- `BlueOak-1.0.0`, `0BSD`, `Unlicense`, `MIT-0`, `CC0-1.0`, `Python-2.0` (argparse) and
  `CC-BY-4.0` (caniuse-lite data) are permissive or public-domain-equivalent terms.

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

## How to regenerate the npm tallies

From the development stack:

```bash
for c in traefik-manager-api traefik-manager-ui; do
  docker exec -w /app "$c" npx --yes license-checker --summary
done
```

or, without extra tooling, walk `node_modules/**/package.json` and group by the `license`
field (that is what produced the tables above). Review every entry that is not MIT, ISC,
Apache-2.0 or BSD before merging a dependency bump.
