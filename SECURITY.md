# Security Policy

## Supported Versions

| Version | Supported          |
|---------|--------------------|
| 2.x     | Yes                |
| 1.x     | No                 |

## Reporting a Vulnerability

If you discover a security vulnerability in CentralDispatch, please report it responsibly.

**Do NOT open a public GitHub issue for security vulnerabilities.**

Instead, please email: **security@centraldispatch.dev** (or contact the maintainers directly)

Include:
- Description of the vulnerability
- Steps to reproduce
- Potential impact
- Suggested fix (if any)

We will acknowledge your report within 48 hours and aim to provide a fix within 7 days for critical issues.

## Security Considerations

### Authentication

- **Production**: Enable Keycloak SSO (`KEYCLOAK_ENABLED=true`). Without it, dev-mode auto-login is blocked in production (`NODE_ENV=production`).
- **Emergency Access**: A break-glass admin login is available for when SSO is down. It is rate-limited (3 attempts / 15 min), time-limited (4 hours), and triggers notifications on all channels.

### Encryption

- Sensitive data (OVH API keys, SMTP passwords, Discord webhooks) is encrypted at rest using AES-256-GCM with per-record random salts.
- The `ENCRYPTION_KEY` environment variable must be set in production. The application will refuse to start without it.

### Sessions

- Sessions are stored in PostgreSQL via `connect-pg-simple`.
- Session cookies use `httpOnly`, `sameSite: lax`, and optionally `secure` (when `SECURE_COOKIES=true`).
- Sessions expire after 2 hours of inactivity.

### API Security

- All API routes require authentication via `devModeAuth` middleware.
- Write operations require role-based permissions (`requirePermission`).
- Global rate limiting: 200 requests / 15 minutes per IP.
- Auth endpoints: 10 requests / 15 minutes per IP.
- Emergency login: 3 requests / 15 minutes per IP.
- CORS is restricted to the configured `FRONTEND_URL`.

### Docker Socket

CentralDispatch requires access to the Docker socket (`/var/run/docker.sock`) to manage Traefik containers. This grants significant privileges. In production:

- Run the API container as a non-root user where possible
- Consider using a Docker socket proxy (e.g., Tecnativa/docker-socket-proxy) to limit API access
- Only expose the management UI on trusted networks

### Dependencies

- Dependencies are kept up to date (last audit: April 2026)
- `npm audit` is run as part of the CI pipeline
- Prisma 7 client engine mode uses `@prisma/adapter-pg` (no binary downloads)

## Security Headers

The application sets security headers via Helmet:

- `Content-Security-Policy`
- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: SAMEORIGIN`
- `Strict-Transport-Security` (when HTTPS is enabled)
- `X-DNS-Prefetch-Control: off`
- `Referrer-Policy: no-referrer`
