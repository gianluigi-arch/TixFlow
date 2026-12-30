#!/bin/sh
set -e

echo "Validating application configuration..."
node -e "require('./dist/config/env.js')"

echo "Running Prisma database migrations..."
prisma migrate deploy

echo "Starting TixFlow backend server..."
exec node dist/server.js
