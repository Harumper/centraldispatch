#!/bin/sh
# ===========================================
# Traefik Manager Backend - Startup Script
# ===========================================

set -e

# Disable Prisma's interactive output (removes ANSI escape sequences in logs)
export CI=true

echo "=== Starting Traefik Manager Backend ==="

# Create required directories
echo "Creating required directories..."
mkdir -p /app/coraza-instances
mkdir -p /app/traefik-instances

# Wait for database to be ready
echo "Waiting for database connection..."
MAX_RETRIES=30
RETRY_COUNT=0

while [ $RETRY_COUNT -lt $MAX_RETRIES ]; do
  if echo "SELECT 1" | npx prisma db execute --schema=/app/src/prisma/schema.prisma --stdin > /dev/null 2>&1; then
    echo "Database is ready!"
    break
  fi
  RETRY_COUNT=$((RETRY_COUNT + 1))
  echo "Waiting for database... (attempt $RETRY_COUNT/$MAX_RETRIES)"
  sleep 2
done

if [ $RETRY_COUNT -eq $MAX_RETRIES ]; then
  echo "ERROR: Could not connect to database after $MAX_RETRIES attempts"
  exit 1
fi

# Apply Prisma schema changes (db push)
echo "Applying Prisma schema changes..."
npx prisma db push --schema=/app/src/prisma/schema.prisma --accept-data-loss 2>&1 || {
  echo "Warning: prisma db push failed, trying without --accept-data-loss..."
  npx prisma db push --schema=/app/src/prisma/schema.prisma 2>&1 || {
    echo "ERROR: Failed to apply Prisma schema changes"
    exit 1
  }
}

echo "Prisma schema is up to date!"

# Generate Prisma client (in case schema changed)
echo "Regenerating Prisma client..."
npx prisma generate --schema=/app/src/prisma/schema.prisma

echo "=== Starting application ==="

# Start the application using tsx (supports both .js and .ts files)
exec npm run dev
