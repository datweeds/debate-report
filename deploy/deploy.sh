#!/bin/bash
# Run this on the Contabo server to deploy or update debate-report.
# First run: sets up PM2 and builds.
# Subsequent runs: pulls latest, rebuilds, restarts.

set -e

APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"

echo "==> Pulling latest code..."
cd "$APP_DIR"
git pull origin main

echo "==> Running database migrations..."
set -a; [ -f "$APP_DIR/.env.production.local" ] && . "$APP_DIR/.env.production.local"; set +a
# Each migration runs once: schema_migrations records the ones applied. (Until
# 2026-12 every migration ran on every deploy, and one-off data fixes in them
# kept undoing people's settings, e.g. Apply Societies reverting to Invite.)
export PGPASSWORD="${DB_PASSWORD}"
db() { psql -h localhost -U debate_report -d debate_report -X -q -v ON_ERROR_STOP=1 "$@"; }
db -c "CREATE TABLE IF NOT EXISTS schema_migrations (filename TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())"
# The first time on a database that already has the app's tables: every migration
# up to now has run, so record them all without running them again
if [ "$(db -At -c "SELECT (SELECT count(*) FROM schema_migrations) = 0 AND to_regclass('public.customers') IS NOT NULL")" = t ]; then
  echo "    recording the existing migrations as applied (first run with tracking)"
  for f in "$APP_DIR"/db/migrations/*.sql; do
    echo "INSERT INTO schema_migrations (filename) VALUES (:'fn') ON CONFLICT DO NOTHING;" | db -v fn="$(basename "$f")"
  done
fi
for f in "$APP_DIR"/db/migrations/*.sql; do
  name="$(basename "$f")"
  done_already="$(echo "SELECT 1 FROM schema_migrations WHERE filename = :'fn';" | db -At -v fn="$name")"
  [ -n "$done_already" ] && continue
  echo "    applying $name"
  # A failing migration stops the deploy (set -e) and isn't recorded, so it's retried next time
  if ! out="$(db -f "$f" 2>&1)"; then
    echo "$out" | grep -v 'NOTICE' || true
    echo "    FAILED: $name (deploy stopped; nothing after it was applied)"; exit 1
  fi
  echo "$out" | grep -v 'NOTICE' || true
  echo "INSERT INTO schema_migrations (filename) VALUES (:'fn');" | db -v fn="$name"
done

echo "==> Installing dependencies..."
npm ci

echo "==> Building..."
npm run build

echo "==> Restarting PM2..."
# Start if not running, restart if already running
npx pm2 describe debate-report > /dev/null 2>&1 \
  && npx pm2 restart debate-report --update-env \
  || npx pm2 start ecosystem.config.cjs

npx pm2 save

echo "==> Done. debate-report is running on port 3004."
