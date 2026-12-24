#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ENV_FILE="${ENV_FILE:-${ROOT_DIR}/.env.production}"
COMPOSE_FILE="${COMPOSE_FILE:-${ROOT_DIR}/docker-compose.prod.yml}"
DEPLOY_TAG_FILE="${ROOT_DIR}/.last_deployed_sha"

"${ROOT_DIR}/infra/deploy/preflight.sh"

set -a
# shellcheck disable=SC1090
. "$ENV_FILE"
set +a

if git -C "$ROOT_DIR" rev-parse HEAD >/dev/null 2>&1; then
  git -C "$ROOT_DIR" rev-parse HEAD > "$DEPLOY_TAG_FILE"
fi

echo "Building production images..."
docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" build

echo "Starting PostgreSQL and Redis..."
docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" up -d postgres redis

echo "Waiting for PostgreSQL readiness..."
for _ in $(seq 1 30); do
  if docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" exec -T postgres pg_isready -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" >/dev/null 2>&1; then
    break
  fi
  sleep 2
done

# Take pre-migration safety backup if alembic_version already exists.
if docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" exec -T postgres \
  psql -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" -tAc "SELECT 1 FROM information_schema.tables WHERE table_name='alembic_version'" | grep -q 1; then
  echo "Existing schema detected; taking pre-migration backup..."
  "${ROOT_DIR}/infra/deploy/backup_postgres.sh"
fi

echo "Running Alembic migrations as migration owner role..."
MIGRATION_DB_URL="postgresql+asyncpg://${POSTGRES_USER}:${POSTGRES_PASSWORD}@postgres:5432/${POSTGRES_DB}"
docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" run --rm --no-deps \
  -e DATABASE_URL="$MIGRATION_DB_URL" \
  api alembic -c /workspace/database/alembic.ini upgrade head

echo "Bootstrapping least-privilege runtime DB roles..."
"${ROOT_DIR}/infra/deploy/bootstrap_db_roles.sh"

echo "Starting application, worker, egress-proxy, and Caddy services..."
docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" up -d --remove-orphans

echo "Waiting for API readiness..."
for i in $(seq 1 30); do
  if docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" exec -T api curl -fsS http://127.0.0.1:8000/readyz >/dev/null 2>&1; then
    echo "API is ready."
    exit 0
  fi
  sleep 2
done

echo "ERROR: API failed to become ready within 60s." >&2
exit 1
