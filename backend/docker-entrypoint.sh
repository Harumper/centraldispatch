#!/bin/sh
set -e

echo "Running database migrations..."
npx prisma db push --schema=./src/prisma/schema.prisma --accept-data-loss --skip-generate

echo "Starting application..."
exec node dist/index.js
