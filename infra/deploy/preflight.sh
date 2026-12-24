#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ENV_FILE="${ENV_FILE:-${ROOT_DIR}/.env.production}"
COMPOSE_FILE="${COMPOSE_FILE:-${ROOT_DIR}/docker-compose.prod.yml}"

if [ ! -f "$ENV_FILE" ]; then
  echo "ERROR: Missing $ENV_FILE. Copy .env.production.example and populate real secrets first." >&2
  exit 1
fi

PERMS="$(stat -c '%a' "$ENV_FILE" 2>/dev/null || echo "")"
if [ -n "$PERMS" ] && [ "$PERMS" != "600" ] && [ "$PERMS" != "400" ]; then
  echo "WARNING: $ENV_FILE permissions are $PERMS; run 'chmod 600 $ENV_FILE'." >&2
fi

set -a
# shellcheck disable=SC1090
. "$ENV_FILE"
set +a

fail() {
  echo "PREFLIGHT FAILED: $1" >&2
  exit 1
}

require_nonempty() {
  local name="$1"
  local val="${!name:-}"
  [ -n "$val" ] || fail "$name is empty"
  case "$val" in
    *REPLACE_WITH*|*dev-only*|*minioadmin*|*yourdomain.com*)
      fail "$name still contains a placeholder value"
      ;;
  esac
}

require_nonempty "APP_DOMAIN"
require_nonempty "POSTGRES_DB"
require_nonempty "POSTGRES_USER"
require_nonempty "POSTGRES_PASSWORD"
require_nonempty "APP_API_DB_USER"
require_nonempty "APP_API_DB_PASSWORD"
require_nonempty "APP_WORKER_DB_USER"
require_nonempty "APP_WORKER_DB_PASSWORD"
require_nonempty "REDIS_PASSWORD"
require_nonempty "SECRET_KEY"
require_nonempty "ENCRYPTION_KEY"
require_nonempty "OBJECT_STORAGE_BUCKET"
require_nonempty "OBJECT_STORAGE_ACCESS_KEY"
require_nonempty "OBJECT_STORAGE_SECRET_KEY"
require_nonempty "SMTP_HOST"
require_nonempty "SMTP_FROM"
require_nonempty "SCAN_USER_AGENT"

[ "${#SECRET_KEY}" -ge 32 ] || fail "SECRET_KEY must be at least 32 characters"
[ "${#ENCRYPTION_KEY}" -ge 32 ] || fail "ENCRYPTION_KEY must be at least 32 characters"
[ "${STORAGE_PROVIDER:-}" = "s3" ] || fail "STORAGE_PROVIDER must be 's3'"
[ "${SMTP_USE_TLS:-}" = "true" ] || fail "SMTP_USE_TLS must be 'true'"

case "${APP_DOMAIN}" in
  localhost*|127.0.0.1*) fail "APP_DOMAIN must not be localhost" ;;
esac
case "${CORS_ORIGINS:-}" in
  *\**|*localhost*) fail "CORS_ORIGINS must not contain '*' or localhost" ;;
esac
case "${SCAN_USER_AGENT}" in
  *example.com*) fail "SCAN_USER_AGENT must not contain example.com" ;;
esac

if [ "${POSTGRES_USER}" = "postgres" ] && [ "${POSTGRES_PASSWORD}" = "website_audit" ]; then
  fail "POSTGRES_PASSWORD must not use default dev password"
fi

# Verify disk space (require >= 5 GB free on repo/docker volume path)
AVAIL_KB="$(df -Pk "$ROOT_DIR" | awk 'NR==2 {print $4}')"
if [ -n "$AVAIL_KB" ] && [ "$AVAIL_KB" -lt 5242880 ]; then
  fail "Insufficient free disk space (< 5 GB available)"
fi

docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" config --quiet
echo "Preflight checks passed."
