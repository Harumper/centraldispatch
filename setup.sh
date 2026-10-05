#!/bin/bash
# ===========================================
# Traefik Manager - First-time Setup Script
# ===========================================
# Run this script once before starting the application
# Usage: ./setup.sh [-y|--auto] [--host HOST] [--api-port PORT] [--frontend-port PORT] [--dns-admin-port PORT]
# ===========================================

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE="$SCRIPT_DIR/.env"

# Default values
AUTO_MODE=false
CUSTOM_HOST=""
CUSTOM_API_PORT=""
CUSTOM_FRONTEND_PORT=""
CUSTOM_POSTGRES_PORT=""
CUSTOM_DNS_PORT=""
CUSTOM_DNS_ADMIN_PORT=""

# Parse arguments
while [[ $# -gt 0 ]]; do
    case $1 in
        -y|--auto|--yes)
            AUTO_MODE=true
            shift
            ;;
        --host)
            CUSTOM_HOST="$2"
            shift 2
            ;;
        --api-port)
            CUSTOM_API_PORT="$2"
            shift 2
            ;;
        --frontend-port)
            CUSTOM_FRONTEND_PORT="$2"
            shift 2
            ;;
        --postgres-port)
            CUSTOM_POSTGRES_PORT="$2"
            shift 2
            ;;
        --dns-port)
            CUSTOM_DNS_PORT="$2"
            shift 2
            ;;
        --dns-admin-port)
            CUSTOM_DNS_ADMIN_PORT="$2"
            shift 2
            ;;
        -h|--help)
            echo "Usage: ./setup.sh [OPTIONS]"
            echo ""
            echo "Options:"
            echo "  -y, --auto         Non-interactive mode (use defaults)"
            echo "  --host HOST        Set server hostname/IP"
            echo "  --api-port PORT    Set API port (default: 23000)"
            echo "  --frontend-port    Set frontend port (default: 23001)"
            echo "  --postgres-port    Set PostgreSQL port (default: 23002)"
            echo "  --dns-port PORT    Set DNS port (default: 23053)"
            echo "  --dns-admin-port   Set DNS admin UI port (default: 23080)"
            echo "  -h, --help         Show this help"
            exit 0
            ;;
        *)
            echo "Unknown option: $1"
            exit 1
            ;;
    esac
done

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
NC='\033[0m'

# Generate secure random string
generate_secret() {
    local length=${1:-32}
    if command -v openssl &> /dev/null; then
        openssl rand -base64 48 | tr -dc 'a-zA-Z0-9' | head -c "$length"
    else
        head -c 100 /dev/urandom | tr -dc 'a-zA-Z0-9' | head -c "$length"
    fi
}

# Generate password
generate_password() {
    generate_secret 24
}

print_banner() {
    echo -e "${CYAN}"
    echo "╔═══════════════════════════════════════════════════════════╗"
    echo "║                                                           ║"
    echo "║            TRAEFIK MANAGER - SETUP                        ║"
    echo "║                                                           ║"
    echo "╚═══════════════════════════════════════════════════════════╝"
    echo -e "${NC}"
}

print_banner

# Check if .env already exists
if [ -f "$ENV_FILE" ]; then
    echo -e "${YELLOW}[!] .env file already exists${NC}"
    if [ "$AUTO_MODE" = true ]; then
        echo -e "${GREEN}[✓] Auto mode: keeping existing .env file${NC}"
        exit 0
    fi
    echo ""
    read -p "Do you want to regenerate it? This will overwrite existing secrets! (y/N): " -n 1 -r
    echo
    if [[ ! $REPLY =~ ^[Yy]$ ]]; then
        echo -e "${GREEN}[✓] Keeping existing .env file${NC}"
        echo ""
        echo -e "To start the application, run:"
        echo -e "  ${CYAN}docker compose -f docker-compose.prod.yml up -d${NC}"
        exit 0
    fi
    echo ""
    echo -e "${YELLOW}[!] Regenerating .env file...${NC}"
fi

echo -e "${BLUE}[*] Generating secure secrets...${NC}"

# Generate all secrets
JWT_SECRET=$(generate_secret 64)
ENCRYPTION_KEY=$(generate_secret 32)
SESSION_SECRET=$(generate_secret 48)
POSTGRES_PASSWORD=$(generate_password)
DNS_ADMIN_PASSWORD=$(generate_password)

# Try to detect server IP
SERVER_IP=$(hostname -I 2>/dev/null | awk '{print $1}' || echo "localhost")

echo -e "${BLUE}[*] Detected server IP: ${GREEN}$SERVER_IP${NC}"

if [ "$AUTO_MODE" = true ]; then
    # Use custom values or defaults in auto mode
    SERVER_HOST=${CUSTOM_HOST:-$SERVER_IP}
    API_PORT=${CUSTOM_API_PORT:-23000}
    FRONTEND_PORT=${CUSTOM_FRONTEND_PORT:-23001}
    POSTGRES_PORT=${CUSTOM_POSTGRES_PORT:-23002}
    DNS_PORT=${CUSTOM_DNS_PORT:-23053}
    DNS_ADMIN_PORT=${CUSTOM_DNS_ADMIN_PORT:-23080}
    echo -e "${BLUE}[*] Auto mode: using default configuration${NC}"
else
    echo ""
    # Ask for server host
    read -p "Enter server hostname/IP [$SERVER_IP]: " INPUT_HOST
    SERVER_HOST=${INPUT_HOST:-$SERVER_IP}

    # Ask for ports (with defaults)
    echo ""
    echo -e "${BLUE}[*] Port configuration (press Enter for defaults):${NC}"
    read -p "API Port [23000]: " INPUT_API_PORT
    API_PORT=${INPUT_API_PORT:-23000}

    read -p "Frontend Port [23001]: " INPUT_FRONTEND_PORT
    FRONTEND_PORT=${INPUT_FRONTEND_PORT:-23001}

    read -p "PostgreSQL Port [23002]: " INPUT_POSTGRES_PORT
    POSTGRES_PORT=${INPUT_POSTGRES_PORT:-23002}

    read -p "DNS Port [23053]: " INPUT_DNS_PORT
    DNS_PORT=${INPUT_DNS_PORT:-23053}

    read -p "DNS Admin UI Port [23080]: " INPUT_DNS_ADMIN_PORT
    DNS_ADMIN_PORT=${INPUT_DNS_ADMIN_PORT:-23080}
fi

# Create .env file
echo ""
echo -e "${BLUE}[*] Creating .env file...${NC}"

cat > "$ENV_FILE" << EOF
# ===========================================
# Traefik Manager - Auto-generated Environment
# ===========================================
# Generated on: $(date -Iseconds)
# WARNING: Keep this file secure and never commit to git!
# ===========================================

# ===========================================
# Server Configuration
# ===========================================
SERVER_HOST=$SERVER_HOST
NODE_ENV=production

# ===========================================
# Ports
# ===========================================
API_PORT=$API_PORT
FRONTEND_PORT=$FRONTEND_PORT
POSTGRES_PORT=$POSTGRES_PORT
DNS_PORT=$DNS_PORT
DNS_ADMIN_PORT=$DNS_ADMIN_PORT

# ===========================================
# PostgreSQL
# ===========================================
POSTGRES_USER=traefik_manager
POSTGRES_PASSWORD=$POSTGRES_PASSWORD
POSTGRES_DB=traefik_manager

# ===========================================
# Security (auto-generated)
# ===========================================
JWT_SECRET=$JWT_SECRET
ENCRYPTION_KEY=$ENCRYPTION_KEY
SESSION_SECRET=$SESSION_SECRET

# ===========================================
# Keycloak SSO (optional)
# ===========================================
KEYCLOAK_ENABLED=false
KEYCLOAK_URL=
KEYCLOAK_REALM=
KEYCLOAK_CLIENT_ID=
KEYCLOAK_CLIENT_SECRET=

# ===========================================
# DNS Server
# ===========================================
DNS_ADMIN_PASSWORD=$DNS_ADMIN_PASSWORD
DNS_SERVER_IP=$SERVER_HOST

# ===========================================
# Paths
# ===========================================
HOST_CERTS_PATH=$SCRIPT_DIR/certs
HOST_CONFIG_PATH=/var/lib/docker/volumes/traefik_manager_instances/_data

# ===========================================
# Frontend
# ===========================================
# The UI calls the API through its own origin (/api via nginx); no VITE_API_URL needed.
VITE_APP_NAME=CentralDispatch

# ===========================================
# Docker
# ===========================================
DOCKER_NETWORK=traefik_network
EOF

chmod 600 "$ENV_FILE"

# Create necessary directories
echo -e "${BLUE}[*] Creating directories...${NC}"
mkdir -p "$SCRIPT_DIR/certs"

# Create Docker network if it doesn't exist
echo -e "${BLUE}[*] Creating Docker network...${NC}"
docker network create traefik_network 2>/dev/null || true

echo ""
echo -e "${GREEN}╔═══════════════════════════════════════════════════════════╗${NC}"
echo -e "${GREEN}║                 SETUP COMPLETE!                           ║${NC}"
echo -e "${GREEN}╚═══════════════════════════════════════════════════════════╝${NC}"
echo ""
echo -e "${YELLOW}┌─────────────────────────────────────────────────────────────┐${NC}"
echo -e "${YELLOW}│  SAVE THESE CREDENTIALS - They won't be shown again!        │${NC}"
echo -e "${YELLOW}├─────────────────────────────────────────────────────────────┤${NC}"
echo -e "${YELLOW}│${NC}  PostgreSQL Password: ${GREEN}$POSTGRES_PASSWORD${NC}"
echo -e "${YELLOW}│${NC}  DNS Admin Password:  ${GREEN}$DNS_ADMIN_PASSWORD${NC}"
echo -e "${YELLOW}└─────────────────────────────────────────────────────────────┘${NC}"
echo ""
echo -e "${BLUE}Access URLs:${NC}"
echo -e "  Frontend:  ${CYAN}http://$SERVER_HOST:$FRONTEND_PORT${NC}"
echo -e "  API:       ${CYAN}http://$SERVER_HOST:$API_PORT${NC}"
echo -e "  DNS Admin: ${CYAN}http://$SERVER_HOST:$DNS_ADMIN_PORT${NC}"
echo ""
echo -e "${GREEN}To start the application:${NC}"
echo -e "  ${CYAN}docker compose -f docker-compose.prod.yml up -d${NC}"
echo ""
echo -e "${GREEN}To view logs:${NC}"
echo -e "  ${CYAN}docker compose -f docker-compose.prod.yml logs -f${NC}"
echo ""
