"""Artifact storage & PDF reporting bridge for API service."""

from __future__ import annotations

try:
    from services.orchestrator.app.reporting import (
        build_report_snapshot_payload,
        delete_artifact_bytes,
        generate_frozen_pdf_report,
        read_artifact_bytes,
        store_artifact_bytes,
    )
except ImportError:
    from app.reporting import (  # type: ignore
        build_report_snapshot_payload,
        delete_artifact_bytes,
        generate_frozen_pdf_report,
        read_artifact_bytes,
        store_artifact_bytes,
    )

__all__ = [
    "build_report_snapshot_payload",
    "delete_artifact_bytes",
    "generate_frozen_pdf_report",
    "read_artifact_bytes",
    "store_artifact_bytes",
]
