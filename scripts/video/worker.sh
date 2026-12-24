#!/bin/bash
# Start the Video Studio worker with the app's settings (pm2 runs this: see ecosystem.config.cjs).
cd "$(dirname "$0")/../.." || exit 1
set -a
[ -f .env.local ] && . ./.env.local
[ -f .env.production.local ] && . ./.env.production.local
set +a
export JITI_ALIAS="{\"@/\":\"$PWD/\"}"
exec node node_modules/.bin/jiti scripts/video/worker.ts
