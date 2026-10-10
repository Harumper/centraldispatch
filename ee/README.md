# ee/ — Pro modules

The CentralDispatch **Pro modules** live in the directories named `ee`:

| Path | Content |
|---|---|
| `backend/src/ee/` | VPN remote backends, per-container delegation (server side) |
| `backend/tests/ee/` | their tests |
| `frontend/src/ee/` | their screens and translations |
| `ee/agent/` | `cd-agent`, the backend certificate agent (Go) |

`backend/src/ee/LICENSE` and `frontend/src/ee/LICENSE` are exact copies of [LICENSE](LICENSE)
(checked in CI): they put the license text inside each build context, so every Docker image
ships it (`/usr/share/licenses/centraldispatch/LICENSE.ee`).

They are **source-available** under the [CentralDispatch Commercial License](LICENSE) —
**not open source**. Free for personal or non-commercial use and for organizations within
the free-use threshold published by the licensor ([COMMERCIAL.md](../COMMERCIAL.md)); a commercial
license is required above it.

Everything outside these directories is the CentralDispatch core, **open source** under the
[GNU AGPL v3.0 or later](../LICENSE). The core builds and runs without them: the Pro modules
are loaded optionally (`backend/src/eeRegistry.ts`, `frontend/src/eeModules.ts`).
