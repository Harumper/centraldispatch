#!/bin/sh
# ===========================================
# WAF Container Entrypoint
# Substitutes environment variables and starts NGINX
# ===========================================

set -e

echo "=== Traefik Manager WAF Container ==="
echo "Backend: ${BACKEND}"
echo "Port: ${PORT}"
echo "Mode: ${MODSEC_RULE_ENGINE}"
echo "Paranoia Level: ${PARANOIA}"
echo "Inbound Threshold: ${ANOMALY_INBOUND}"
echo "Outbound Threshold: ${ANOMALY_OUTBOUND}"
echo "==================================="

# Create required directories
mkdir -p /var/log/modsecurity
mkdir -p /var/log/nginx
mkdir -p /tmp/client_temp
mkdir -p /tmp/proxy_temp
mkdir -p /tmp/fastcgi_temp
mkdir -p /tmp/uwsgi_temp
mkdir -p /tmp/scgi_temp

# Process nginx.conf template
echo "Processing nginx.conf template..."
envsubst '${BACKEND} ${PORT} ${MAX_REQUEST_BODY_SIZE} ${MODSEC_RULE_ENGINE} ${PARANOIA} ${TIMEOUT}' \
    < /etc/nginx/templates/nginx.conf.template \
    > /etc/nginx/nginx.conf

# Process ModSecurity override config
echo "Processing ModSecurity config..."
envsubst '${MODSEC_RULE_ENGINE} ${MAX_REQUEST_BODY_SIZE}' \
    < /etc/modsecurity.d/modsecurity-override.conf \
    > /etc/modsecurity.d/modsecurity-override.conf.tmp
mv /etc/modsecurity.d/modsecurity-override.conf.tmp /etc/modsecurity.d/modsecurity-override.conf

# Process CRS setup override
echo "Processing CRS config..."
envsubst '${PARANOIA} ${BLOCKING_PARANOIA} ${ANOMALY_INBOUND} ${ANOMALY_OUTBOUND}' \
    < /etc/modsecurity.d/owasp-crs/crs-setup-override.conf \
    > /etc/modsecurity.d/owasp-crs/crs-setup-override.conf.tmp
mv /etc/modsecurity.d/owasp-crs/crs-setup-override.conf.tmp /etc/modsecurity.d/owasp-crs/crs-setup-override.conf

# Test nginx configuration
echo "Testing nginx configuration..."
nginx -t

echo "Starting nginx..."
exec "$@"
