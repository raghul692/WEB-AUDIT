#!/bin/sh
set -e

exec celery -A services.orchestrator.app.dispatcher worker \
  -Q "${ORCHESTRATOR_QUEUES:-orchestrator,reports,webhooks,maintenance}" \
  --loglevel="${LOG_LEVEL:-info}" \
  --concurrency="${ORCHESTRATOR_CONCURRENCY:-2}" \
  --max-tasks-per-child=100
