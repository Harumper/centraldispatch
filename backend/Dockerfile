# ===========================================
# Traefik Manager Backend - Dockerfile
# ===========================================

FROM node:22-alpine

WORKDIR /app

# Install dependencies for Prisma, Docker and locale support
RUN apk add --no-cache openssl curl musl-locales musl-locales-lang

# Set locale for proper character encoding
ENV LANG=C.UTF-8
ENV LC_ALL=C.UTF-8

# Copy package files
COPY package*.json ./

# Install dependencies
RUN npm install

# Copy Prisma schema
COPY src/prisma ./src/prisma

# Generate Prisma client
RUN npx prisma generate --schema=./src/prisma/schema.prisma

# Copy source code
COPY . .

# Make startup script executable
RUN chmod +x /app/scripts/start.sh

# nebula-cert (MIT) for the opt-in VPN module — same pinned digest as Dockerfile.prod
COPY --from=nebulaoss/nebula:1.11.2@sha256:355354d65739b74d4e4949e46c67aefb87a5de05593efdd5441782d5a0a18e9f /nebula-cert /usr/local/bin/nebula-cert

# Expose port
EXPOSE 3000

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://127.0.0.1:3000/api/health || exit 1

# Start command - uses startup script that applies Prisma migrations
CMD ["/bin/sh", "/app/scripts/start.sh"]
