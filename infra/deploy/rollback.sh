#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ENV_FILE="${ENV_FILE:-${ROOT_DIR}/.env.production}"
COMPOSE_FILE="${COMPOSE_FILE:-${ROOT_DIR}/docker-compose.prod.yml}"
TARGET_REF="${1:-}"

if [ -z "$TARGET_REF" ] && [ -f "${ROOT_DIR}/.last_deployed_sha" ]; then
  TARGET_REF="$(cat "${ROOT_DIR}/.last_deployed_sha")"
fi

if [ -z "$TARGET_REF" ]; then
  echo "Usage: $0 <git-commit-or-tag>" >&2
  exit 1
fi

echo "Checking out target ref $TARGET_REF..."
git -C "$ROOT_DIR" fetch --all --tags
git -C "$ROOT_DIR" checkout --detach "$TARGET_REF"

echo "Rebuilding and restarting services (volumes preserved)..."
docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" build
docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" up -d --remove-orphans

echo "Rollback containers restarted on $TARGET_REF."
echo "NOTE: If a schema downgrade is required, inspect backups in ${ROOT_DIR}/backups/ and run:"
echo "  gunzip -c backups/<file>.dump.gz | docker compose --env-file .env.production -f docker-compose.prod.yml exec -T postgres pg_restore -U \$POSTGRES_USER -d \$POSTGRES_DB --clean --if-exists"
