# Authentication & users

Local accounts, Keycloak SSO and the break-glass account — they can coexist. The app also
ships a built-in Keycloak **diagnostic and prefilled setup guide** (Settings → Authentication),
which is the fastest way to configure SSO. (Back to the [README](../README.md).)

## Authentication and users

Three ways in, which can coexist:

- **Local accounts** — email + password, hashed with scrypt, with a lockout after repeated
  failures. On by default when Keycloak is off; `LOCAL_AUTH_ENABLED=true` keeps them next
  to Keycloak, `false` makes SSO the only door.
- **Keycloak SSO** (`KEYCLOAK_ENABLED=true`) — an SSO identity is linked to an existing
  account only when Keycloak reports the email as **verified**.
- **Emergency account** (break glass) — for recovery only, enabled from the server for a
  limited window (default 4 h), whatever the other settings:

```bash
# once: create the emergency account (asks for a password, 16 characters minimum)
docker exec -it traefik-manager-api node scripts/setup-emergency.js
# activate it, then sign in with "Emergency access" on the login page
docker exec -it traefik-manager-api node scripts/enable-emergency.js
```

**Users** (administrators only) creates accounts in one of two forms:

- **Local** — the server generates a **temporary password**, shown once; the user must
  change it at first sign-in.
- **SSO-only** — no password; the user signs in through Keycloak. An administrator can
  later give such an account an initial password if local login is on.

Roles: **viewer** (read-only), **operator** (view, deploy, start, stop — no deletion, no
user management), **admin** (everything). The app refuses changes that would leave no
usable administrator, and warns at boot when the configured login methods lock every admin
out. Roles set the *level* of action, not the *scope*: see [Security](#security).

## Security model
## Security

**By default CentralDispatch is single-tenant: there is no per-user isolation.** Every
authenticated user acts on **all** managed instances, domains and containers. (The optional
[delegation](delegation.md) module adds **client** accounts isolated per container; staff
roles stay unscoped.) RBAC
(`viewer` / `operator` / `admin`) gates the *level* of action, not the *scope* — it does
not restrict *which* resources a user can see or touch. Only grant accounts to people you
trust with the whole managed infrastructure, and do not expose the app as a partitioned
multi-user service.

There is no unauthenticated access path (local development signs in with the seeded dev administrator, see [configuration](configuration.md)). See [SECURITY.md](../SECURITY.md) for
the full security model, threat scope, known single-tenant limitations, and the reporting
policy.
