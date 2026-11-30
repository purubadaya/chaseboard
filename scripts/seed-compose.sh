#!/bin/sh
set -eu

if docker compose version >/dev/null 2>&1; then
  set -- docker compose
else
  set -- docker-compose
fi

exec "$@" exec -T app sh scripts/entry.sh npm run seed:inside
