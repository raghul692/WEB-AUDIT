#!/bin/sh
set -e

# Rate limiting uses Redis sliding-window state, so UVICORN_WORKERS can safely scale > 1.
exec uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers "${UVICORN_WORKERS:-1}" --proxy-headers --forwarded-allow-ips="${FORWARDED_ALLOW_IPS:-127.0.0.1}"
