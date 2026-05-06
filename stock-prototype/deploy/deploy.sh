#!/bin/bash
set -e

APP_DIR="/home/aowdtxtk/prototype-stock.aowdtech.com"
LOG_DIR="/home/aowdtxtk/logs"

log() {
  echo "[$(date '+%Y-%m-%d %H:%M:%S')] $1"
}

log "=== Deploy started ==="

mkdir -p "$LOG_DIR"
cd "$APP_DIR"

log "Pulling latest code..."
git pull origin main

log "Installing dependencies..."
pnpm install --frozen-lockfile

log "Running database migrations..."
pnpm prisma migrate deploy

log "Building app..."
pnpm build

log "Restarting app..."
pm2 restart prototype-stock 2>/dev/null || pm2 start deploy/ecosystem.config.cjs --env production

log "=== Deploy complete ==="
pm2 status prototype-stock
