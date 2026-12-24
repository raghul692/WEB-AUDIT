#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ENV_FILE="${ENV_FILE:-${ROOT_DIR}/.env.production}"
COMPOSE_FILE="${COMPOSE_FILE:-${ROOT_DIR}/docker-compose.prod.yml}"

set -a
# shellcheck disable=SC1090
. "$ENV_FILE"
set +a

escape_sql_literal() {
  printf '%s' "$1" | sed "s/'/''/g"
}

escape_sql_ident() {
  printf '%s' "$1" | sed 's/"/""/g'
}

API_USER_IDENT="$(escape_sql_ident "${APP_API_DB_USER:-app_api_user}")"
WORKER_USER_IDENT="$(escape_sql_ident "${APP_WORKER_DB_USER:-app_worker_user}")"
API_PW_LIT="$(escape_sql_literal "${APP_API_DB_PASSWORD}")"
WORKER_PW_LIT="$(escape_sql_literal "${APP_WORKER_DB_PASSWORD}")"

# Pipe SQL over stdin so passwords never appear in container process argv or ps output.
docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" exec -T postgres \
  psql -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" -v ON_ERROR_STOP=1 >/dev/null <<SQL
DO \$\$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${API_USER_IDENT}') THEN
        EXECUTE format('CREATE ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS INHERIT PASSWORD %L', '${API_USER_IDENT}', '${API_PW_LIT}');
    ELSE
        EXECUTE format('ALTER ROLE %I WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS INHERIT PASSWORD %L', '${API_USER_IDENT}', '${API_PW_LIT}');
    END IF;
    EXECUTE format('GRANT app_api TO %I', '${API_USER_IDENT}');

    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${WORKER_USER_IDENT}') THEN
        EXECUTE format('CREATE ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS INHERIT PASSWORD %L', '${WORKER_USER_IDENT}', '${WORKER_PW_LIT}');
    ELSE
        EXECUTE format('ALTER ROLE %I WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS INHERIT PASSWORD %L', '${WORKER_USER_IDENT}', '${WORKER_PW_LIT}');
    END IF;
    EXECUTE format('GRANT app_worker TO %I', '${WORKER_USER_IDENT}');
END
\$\$;
SQL

echo "Bootstrapped least-privilege PostgreSQL login roles (${APP_API_DB_USER}, ${APP_WORKER_DB_USER})."
