#!/bin/bash
set -eu
cd "$(dirname "$0")"
if docker compose version >/dev/null 2>&1; then
  compose=(docker compose)
else
  compose=(docker-compose)
fi
docker info >/dev/null
"${compose[@]}" up --build -d --wait
"${compose[@]}" exec -T app sh scripts/entry.sh npm run seed:inside
open http://localhost:3000
