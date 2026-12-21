"""Orchestrator entrypoint - Celery worker and beat scheduler."""

from app.dispatcher import celery_app

if __name__ == "__main__":
    celery_app.start()