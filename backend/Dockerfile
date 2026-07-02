# ===========================================
# Traefik Manager Backend - Dockerfile
# ===========================================

FROM node:20-alpine

WORKDIR /app

# Install dependencies for Prisma, Docker, mkcert, and locale support
RUN apk add --no-cache openssl nss-tools curl musl-locales musl-locales-lang

# Set locale for proper character encoding
ENV LANG=C.UTF-8
ENV LC_ALL=C.UTF-8

# Install mkcert
RUN curl -L "https://github.com/FiloSottile/mkcert/releases/download/v1.4.4/mkcert-v1.4.4-linux-amd64" -o /usr/local/bin/mkcert && \
    chmod +x /usr/local/bin/mkcert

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

# Expose port
EXPOSE 3000

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://127.0.0.1:3000/api/health || exit 1

# Start command - uses startup script that applies Prisma migrations
CMD ["/bin/sh", "/app/scripts/start.sh"]
