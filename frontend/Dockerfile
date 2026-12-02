# ===========================================
# Traefik Manager Frontend - Dockerfile
# ===========================================

FROM node:22-alpine

WORKDIR /app

# Copy package files
COPY package*.json ./

# Install dependencies
RUN npm install

# Copy source code
COPY . .

# Expose port
EXPOSE 5173

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://127.0.0.1:5173 || exit 1

# Start dev server
CMD ["npm", "run", "dev", "--", "--host"]
