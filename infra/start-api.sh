#!/bin/sh
set -e

# Keep --workers 1 until rate_limit.py is backed by Redis instead of in-process memory.
exec uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers "${UVICORN_WORKERS:-1}" --proxy-headers --forwarded-allow-ips="${FORWARDED_ALLOW_IPS:-127.0.0.1}"
