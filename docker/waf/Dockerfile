# ===========================================
# Traefik Manager - WAF Container
# NGINX + ModSecurity v3 + OWASP CRS
# ===========================================

FROM owasp/modsecurity-crs:nginx-alpine

# Labels
LABEL maintainer="Traefik Manager"
LABEL description="WAF Container with NGINX, ModSecurity v3 and OWASP CRS"

# The base image already supports these environment variables:
# - BACKEND: backend server (host:port)
# - PORT: listening port (default 8080)
# - MODSEC_RULE_ENGINE: On/Off/DetectionOnly
# - PARANOIA: 1-4
# - ANOMALY_INBOUND: inbound anomaly threshold
# - ANOMALY_OUTBOUND: outbound anomaly threshold

# Default environment variables
ENV MODSEC_RULE_ENGINE=DetectionOnly \
    PARANOIA=2 \
    ANOMALY_INBOUND=5 \
    ANOMALY_OUTBOUND=4 \
    BLOCKING_PARANOIA=2 \
    BACKEND=http://localhost:80 \
    PORT=8080

# Expose WAF port
EXPOSE 8080

# Health check — 127.0.0.1, not localhost: in this image localhost resolves to
# IPv6 [::1] while nginx listens on IPv4 only, so the probe was always refused
# and every WAF showed as unhealthy while serving traffic fine.
HEALTHCHECK --interval=30s --timeout=10s --start-period=10s --retries=3 \
    CMD wget --no-verbose --tries=1 --spider http://127.0.0.1:${PORT}/healthz || exit 1
