#!/bin/bash
# Run this on the Contabo server to deploy or update debate-report.
# First run: sets up PM2 and builds.
# Subsequent runs: pulls latest, rebuilds, restarts.
#
# Works for any checkout: live (~/debate-report, branch main) or staging
# (~/debate-report-staging, branch staging). The database comes from that
# checkout's DATABASE_URL; staging also sets PM2_APP / PM2_ECOSYSTEM / APP_PORT
# in its .env.production.local. Without them the live defaults apply.

set -e

APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"

cd "$APP_DIR"
set -a; [ -f "$APP_DIR/.env.production.local" ] && . "$APP_DIR/.env.production.local"; set +a
PM2_APP="${PM2_APP:-debate-report}"
PM2_ECOSYSTEM="${PM2_ECOSYSTEM:-ecosystem.config.cjs}"
APP_PORT="${APP_PORT:-3004}"
BRANCH="$(git rev-parse --abbrev-ref HEAD)"
echo "==> Deploying $PM2_APP from branch $BRANCH"

echo "==> Pulling latest code..."
git pull origin "$BRANCH"

echo "==> Running database migrations..."
# Each migration runs once: schema_migrations records the ones applied. (Until
# 2026-12 every migration ran on every deploy, and one-off data fixes in them
# kept undoing people's settings, e.g. Apply Societies reverting to Invite.)
db() { psql "$DATABASE_URL" -X -q -v ON_ERROR_STOP=1 "$@"; }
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
npx pm2 describe "$PM2_APP" > /dev/null 2>&1 \
  && npx pm2 restart "$PM2_APP" --update-env \
  || npx pm2 start "$PM2_ECOSYSTEM"

# The Video Studio worker, where it runs: video-worker for live, video-worker-staging for staging
# (named from PM2_APP, or set PM2_WORKER). It re-queues the video it's making (pm2 waits up to 15 s).
PM2_WORKER="${PM2_WORKER:-${PM2_APP/debate-report/video-worker}}"
if npx pm2 describe "$PM2_WORKER" > /dev/null 2>&1; then
  echo "==> Restarting $PM2_WORKER..."
  npx pm2 restart "$PM2_WORKER" --update-env
fi

npx pm2 save

echo "==> Done. $PM2_APP is running on port $APP_PORT."
