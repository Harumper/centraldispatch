# ===========================================
# Traefik Manager - WAF Container
# NGINX + ModSecurity v3 + OWASP CRS
# ===========================================

FROM owasp/modsecurity-crs:nginx-alpine

# Labels
LABEL maintainer="Traefik Manager"
LABEL description="WAF Container with NGINX, ModSecurity v3 and OWASP CRS"

# Environment variables for CRS configuration
ENV MODSEC_RULE_ENGINE=DetectionOnly \
    PARANOIA=2 \
    ANOMALY_INBOUND=5 \
    ANOMALY_OUTBOUND=4 \
    BLOCKING_PARANOIA=2 \
    MAX_FILE_SIZE=10485760 \
    MAX_REQUEST_BODY_SIZE=13107200 \
    BACKEND=localhost:80 \
    PORT=8080 \
    PROXY_SSL=off \
    TIMEOUT=60s

# Run as root for configuration
USER root

# Create directories
RUN mkdir -p /etc/nginx/templates \
    && mkdir -p /var/log/modsecurity \
    && mkdir -p /var/log/nginx \
    && mkdir -p /etc/modsecurity.d/custom-rules \
    && mkdir -p /tmp/client_temp /tmp/proxy_temp /tmp/fastcgi_temp /tmp/uwsgi_temp /tmp/scgi_temp

# Copy custom configuration
COPY nginx/nginx.conf /etc/nginx/templates/nginx.conf.template
COPY nginx/modsecurity-override.conf /etc/modsecurity.d/modsecurity-override.conf
COPY nginx/crs-setup-override.conf /etc/modsecurity.d/owasp-crs/crs-setup-override.conf

# Copy entrypoint script
COPY docker-entrypoint.sh /docker-entrypoint.sh
RUN chmod +x /docker-entrypoint.sh

# Expose WAF port
EXPOSE 8080

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD wget --no-verbose --tries=1 --spider http://localhost:8080/health || exit 1

ENTRYPOINT ["/docker-entrypoint.sh"]
CMD ["nginx", "-g", "daemon off;"]
