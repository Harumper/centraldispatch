# ee/ — Pro modules

The CentralDispatch **Pro modules** live in the directories named `ee`:

| Path | Content |
|---|---|
| `backend/src/ee/` | VPN remote backends, per-container delegation (server side) |
| `backend/tests/ee/` | their tests |
| `frontend/src/ee/` | their screens and translations |

They are **source-available** under the [CentralDispatch Commercial License](LICENSE) —
**not open source**. Free for personal or non-commercial use and for organizations within
the free-use threshold published by the licensor; a commercial license is required above it.

Everything outside these directories is the CentralDispatch core, **open source** under the
[GNU AGPL v3.0 or later](../LICENSE). The core builds and runs without them: the Pro modules
are loaded optionally (`backend/src/eeRegistry.ts`, `frontend/src/eeModules.ts`).
