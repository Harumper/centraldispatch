# ===========================================
# Traefik Manager Backend - Dockerfile
# ===========================================

FROM node:20-alpine

WORKDIR /app

# Install dependencies for Prisma, Docker, and mkcert
RUN apk add --no-cache openssl nss-tools curl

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

# Expose port
EXPOSE 3000

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:3000/api/health || exit 1

# Start command
CMD ["npm", "run", "dev"]
