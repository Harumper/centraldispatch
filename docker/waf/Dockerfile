# ===========================================
# Traefik Manager - WAF Container (Coraza + Caddy)
# ===========================================
# Custom WAF image with Coraza WAF module for Caddy
# Used as reverse proxy with WAF protection in front of Traefik dispatchers

FROM caddy:2-builder AS builder

# Build Caddy with Coraza WAF module
RUN xcaddy build \
    --with github.com/corazawaf/coraza-caddy/v2

# ===========================================
# Production image
# ===========================================
FROM caddy:2-alpine

# Copy custom Caddy binary with Coraza module
COPY --from=builder /usr/bin/caddy /usr/bin/caddy

# Create directories for configuration
RUN mkdir -p /etc/caddy /data /config

# Default Caddyfile (will be overwritten by bind mount)
COPY Caddyfile.default /etc/caddy/Caddyfile

# Expose WAF proxy port
EXPOSE 8080

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD wget --no-verbose --tries=1 --spider http://localhost:8080/health || exit 1

# Run Caddy
CMD ["caddy", "run", "--config", "/etc/caddy/Caddyfile", "--adapter", "caddyfile"]
