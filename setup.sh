#!/bin/bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# ===========================================
# Traefik Manager - First-time Setup Script
# ===========================================
# One-command install. Works standalone (downloads the deployment files) or
# inside a clone of the repository (uses the local files).
#   curl -O https://raw.githubusercontent.com/Harumper/centraldispatch/HEAD/setup.sh
#   bash setup.sh
# Usage: ./setup.sh [-y|--auto] [--env-only] [--host HOST] [--api-port PORT]
#                   [--frontend-port PORT] [--postgres-port PORT] [--dns-port PORT]
#                   [--dns-admin-port PORT]
# ===========================================

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE="$SCRIPT_DIR/.env"
COMPOSE_FILE="$SCRIPT_DIR/docker-compose.prod.yml"
RAW_BASE="https://raw.githubusercontent.com/Harumper/centraldispatch/HEAD"

# Default values
AUTO_MODE=false
ENV_ONLY=false
SKIP_ENV=false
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
        --env-only)
            ENV_ONLY=true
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
            echo "  --env-only         Only generate the .env file, do not pull/start the stack"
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

# ===========================================
# Prerequisites
# ===========================================
if ! command -v docker >/dev/null 2>&1; then
    echo -e "${RED}[✗] Docker is not installed (or not in PATH).${NC}"
    echo -e "    Install it first: ${CYAN}https://docs.docker.com/engine/install/${NC}"
    exit 1
fi
if ! docker compose version >/dev/null 2>&1; then
    echo -e "${RED}[✗] The Docker Compose v2 plugin is missing ('docker compose' does not work).${NC}"
    echo -e "    Install it first: ${CYAN}https://docs.docker.com/compose/install/${NC}"
    exit 1
fi

download() {
    # download <url> <dest> — curl or wget, whichever exists
    if command -v curl >/dev/null 2>&1; then curl -fsSL -o "$2" "$1"
    elif command -v wget >/dev/null 2>&1; then wget -qO "$2" "$1"
    else
        echo -e "${RED}[✗] Neither curl nor wget is available to download $1${NC}"; return 1
    fi
}

# ===========================================
# Standalone mode — not inside a clone: fetch the deployment files
# ===========================================
if [ ! -f "$COMPOSE_FILE" ]; then
    echo -e "${BLUE}[*] docker-compose.prod.yml not found — standalone install, downloading deployment files...${NC}"
    for f in docker-compose.prod.yml .env.example; do
        if ! download "$RAW_BASE/$f" "$SCRIPT_DIR/$f"; then
            echo -e "${RED}[✗] Could not download $f from $RAW_BASE${NC}"
            echo -e "    Check your network access to raw.githubusercontent.com, or clone the repository instead:"
            echo -e "    ${CYAN}git clone https://github.com/Harumper/centraldispatch.git${NC}"
            exit 1
        fi
    done
    echo -e "${GREEN}[✓] Deployment files downloaded${NC}"
fi

# Check if .env already exists
if [ -f "$ENV_FILE" ]; then
    echo -e "${YELLOW}[!] .env file already exists${NC}"
    if [ "$AUTO_MODE" = true ]; then
        echo -e "${GREEN}[✓] Auto mode: keeping existing .env file${NC}"
        SKIP_ENV=true
    else
        echo ""
        read -p "Do you want to regenerate it? This will overwrite existing secrets! (y/N): " -n 1 -r
        echo
        if [[ ! $REPLY =~ ^[Yy]$ ]]; then
            echo -e "${GREEN}[✓] Keeping existing .env file${NC}"
            SKIP_ENV=true
        else
            echo ""
            echo -e "${YELLOW}[!] Regenerating .env file...${NC}"
        fi
    fi
fi

get_env() { grep -E "^$1=" "$ENV_FILE" 2>/dev/null | tail -1 | cut -d= -f2-; }

if [ "$SKIP_ENV" = true ]; then
    # Read what the final messages need from the kept .env
    SERVER_HOST=$(get_env SERVER_HOST); SERVER_HOST=${SERVER_HOST:-localhost}
    API_PORT=$(get_env API_PORT); API_PORT=${API_PORT:-23000}
    FRONTEND_PORT=$(get_env FRONTEND_PORT); FRONTEND_PORT=${FRONTEND_PORT:-23001}
    DNS_ADMIN_PORT=$(get_env DNS_ADMIN_PORT); DNS_ADMIN_PORT=${DNS_ADMIN_PORT:-23080}
    if [ "$ENV_ONLY" = true ]; then
        echo -e "To start the application, run:"
        echo -e "  ${CYAN}docker compose -f docker-compose.prod.yml up -d${NC}"
        exit 0
    fi
else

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
HOST_BACKUPS_PATH=$SCRIPT_DIR/backups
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
fi  # SKIP_ENV

# Create necessary directories
echo -e "${BLUE}[*] Creating directories...${NC}"
mkdir -p "$SCRIPT_DIR/certs"

# Backups (F3): sensitive, so never readable by the host's other users — group cd-backups, directory 2750 owned by the
# API's uid (2000) with setgid (every archive inherits the group), archives 0640. The user running this script joins
# the group: rsync / scp them off the machine without root. Idempotent (also fixes a directory created before).
BACKUPS_DIR=$(sed -n 's/^HOST_BACKUPS_PATH=//p' "$ENV_FILE" 2>/dev/null | tail -1); BACKUPS_DIR=${BACKUPS_DIR:-$SCRIPT_DIR/backups}
AS_ROOT=""; [ "$(id -u)" -ne 0 ] && AS_ROOT="sudo"
BACKUPS_ADMIN=${SUDO_USER:-$(id -un)}
protect_backups() { # every step chained: the first failure (sudo refused, no groupadd…) returns, never aborts the install
    $AS_ROOT groupadd -f cd-backups \
      && { [ "$BACKUPS_ADMIN" = root ] || $AS_ROOT usermod -aG cd-backups "$BACKUPS_ADMIN"; } \
      && $AS_ROOT mkdir -p "$BACKUPS_DIR" && $AS_ROOT chown 2000:cd-backups "$BACKUPS_DIR" && $AS_ROOT chmod 2750 "$BACKUPS_DIR" \
      && $AS_ROOT find "$BACKUPS_DIR" -maxdepth 1 -type f -name '*.tar.gz' -exec chgrp cd-backups {} + -exec chmod 0640 {} +
}
if { [ -z "$AS_ROOT" ] || sudo -n true 2>/dev/null || [ -t 0 ]; } && protect_backups; then
    echo -e "${GREEN}[✓] Backups in $BACKUPS_DIR — group cd-backups ($BACKUPS_ADMIN is a member; log in again to use it)${NC}"
else
    mkdir -p "$BACKUPS_DIR" 2>/dev/null || true
    echo -e "${YELLOW}[!] Backups not protected yet (root needed) — run: sudo groupadd -f cd-backups; sudo usermod -aG cd-backups $BACKUPS_ADMIN; sudo chown 2000:cd-backups $BACKUPS_DIR; sudo chmod 2750 $BACKUPS_DIR (the API re-applies 2750 at start anyway)${NC}"
fi

# Create Docker network if it doesn't exist
echo -e "${BLUE}[*] Creating Docker network...${NC}"
docker network create traefik_network 2>/dev/null || true

print_credentials() {
    # Only when this run generated them — they are not re-readable later.
    if [ "$SKIP_ENV" = true ]; then return; fi
    echo -e "${YELLOW}┌─────────────────────────────────────────────────────────────┐${NC}"
    echo -e "${YELLOW}│  SAVE THESE CREDENTIALS - They won't be shown again!        │${NC}"
    echo -e "${YELLOW}├─────────────────────────────────────────────────────────────┤${NC}"
    echo -e "${YELLOW}│${NC}  PostgreSQL Password: ${GREEN}$POSTGRES_PASSWORD${NC}"
    echo -e "${YELLOW}│${NC}  DNS Admin Password:  ${GREEN}$DNS_ADMIN_PASSWORD${NC}"
    echo -e "${YELLOW}└─────────────────────────────────────────────────────────────┘${NC}"
    echo ""
}

if [ "$ENV_ONLY" = true ]; then
    echo ""
    echo -e "${GREEN}╔═══════════════════════════════════════════════════════════╗${NC}"
    echo -e "${GREEN}║                 SETUP COMPLETE!                           ║${NC}"
    echo -e "${GREEN}╚═══════════════════════════════════════════════════════════╝${NC}"
    echo ""
    print_credentials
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
    exit 0
fi

# ===========================================
# Pull the public images and start the stack
# ===========================================
echo ""
echo -e "${BLUE}[*] Pulling the images (first run may take a few minutes)...${NC}"
docker compose -f "$COMPOSE_FILE" pull
echo -e "${BLUE}[*] Starting the stack...${NC}"
docker compose -f "$COMPOSE_FILE" up -d

# ===========================================
# Wait for the API, then print the install token
# ===========================================
echo -e "${BLUE}[*] Waiting for the API to be ready (database migrations run on first boot)...${NC}"
API_READY=false
API_CID=$(docker compose -f "$COMPOSE_FILE" ps -q api)
for _ in $(seq 1 60); do
    # The compose file defines a healthcheck on the API container.
    if [ "$(docker inspect -f '{{.State.Health.Status}}' "$API_CID" 2>/dev/null)" = "healthy" ]; then
        API_READY=true
        break
    fi
    printf '.'
    sleep 3
done
echo ""

TOKEN=""
if [ "$API_READY" = true ]; then
    # The boot banner prints the single-use token on the line after this marker.
    TOKEN=$(docker compose -f "$COMPOSE_FILE" logs api 2>/dev/null \
        | awk '/first administrator with this token:/{getline; print}' \
        | grep -oE '[A-Za-z0-9_-]{32}' | tail -1 || true)
else
    echo -e "${YELLOW}[!] The API is not answering yet. Check the logs:${NC}"
    echo -e "    ${CYAN}docker compose -f docker-compose.prod.yml logs -f api${NC}"
fi

echo ""
echo -e "${GREEN}╔═══════════════════════════════════════════════════════════╗${NC}"
echo -e "${GREEN}║               INSTALLATION COMPLETE!                      ║${NC}"
echo -e "${GREEN}╚═══════════════════════════════════════════════════════════╝${NC}"
echo ""
print_credentials
echo -e "${BLUE}Open the setup wizard:${NC}  ${CYAN}http://$SERVER_HOST:$FRONTEND_PORT${NC}"
if [ -n "$TOKEN" ]; then
    echo -e "${BLUE}Install token (single use):${NC}  ${GREEN}$TOKEN${NC}"
    echo -e "  Paste it in the wizard to create the first administrator."
    echo -e "  A restart of the API prints a new one until an admin exists."
elif [ "$API_READY" = true ]; then
    echo -e "${YELLOW}No first-run token in the logs — this looks like an existing installation.${NC}"
    echo -e "  Sign in with your administrator account."
fi
echo ""
echo -e "${GREEN}To view logs:${NC}  ${CYAN}docker compose -f docker-compose.prod.yml logs -f${NC}"
echo -e "${GREEN}Images:${NC} ':latest' (the newest release). In production, pin a version: ${CYAN}IMAGE_TAG=3.0.1${NC} in .env"
echo ""
