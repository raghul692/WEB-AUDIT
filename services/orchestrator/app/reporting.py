"""Frozen Snapshot PDF Report Generator & Private Storage Helper (ReportLab)."""

from __future__ import annotations

import hashlib
import io
import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List

from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


def _local_storage_dir() -> Path:
    return Path(os.environ.get("LOCAL_ARTIFACT_DIR", "/tmp/website-audit-artifacts"))


def _get_s3_config():
    endpoint = (os.environ.get("OBJECT_STORAGE_ENDPOINT") or os.environ.get("STORAGE_ENDPOINT") or "").strip() or None
    bucket = os.environ.get("OBJECT_STORAGE_BUCKET") or os.environ.get("STORAGE_BUCKET", "website-audit-evidence")
    access_key = os.environ.get("OBJECT_STORAGE_ACCESS_KEY") or os.environ.get("STORAGE_ACCESS_KEY")
    secret_key = os.environ.get("OBJECT_STORAGE_SECRET_KEY") or os.environ.get("STORAGE_SECRET_KEY")
    region = (os.environ.get("STORAGE_REGION") or os.environ.get("AWS_REGION") or "").strip() or None
    provider = os.environ.get("STORAGE_PROVIDER", "local")
    return provider, endpoint, bucket, access_key, secret_key, region


def _build_s3_client(endpoint: str | None, access_key: str, secret_key: str, region: str | None):
    import boto3

    kwargs: dict[str, Any] = {
        "aws_access_key_id": access_key,
        "aws_secret_access_key": secret_key,
    }
    if endpoint:
        kwargs["endpoint_url"] = endpoint
    if region:
        kwargs["region_name"] = region
    return boto3.client("s3", **kwargs)


def store_artifact_bytes(storage_key: str, content: bytes) -> str:
    """Persist artifact bytes to private S3/MinIO or local storage (fail closed on S3 errors)."""
    if ".." in storage_key or storage_key.startswith("/"):
        raise ValueError("Unsafe artifact storage key")

    provider, endpoint, bucket, access_key, secret_key, region = _get_s3_config()
    if provider == "s3":
        if not (access_key and secret_key and bucket):
            raise RuntimeError("S3 storage provider selected but credentials/bucket missing")
        from botocore.exceptions import ClientError

        s3 = _build_s3_client(endpoint, access_key, secret_key, region)
        try:
            s3.head_bucket(Bucket=bucket)
        except ClientError:
            if region and region not in ("us-east-1", "auto"):
                s3.create_bucket(
                    Bucket=bucket,
                    CreateBucketConfiguration={"LocationConstraint": region},
                )
            else:
                s3.create_bucket(Bucket=bucket)
        s3.put_object(Bucket=bucket, Key=storage_key, Body=content)
        return storage_key

    target_path = _local_storage_dir() / storage_key
    target_path.parent.mkdir(parents=True, exist_ok=True)
    target_path.write_bytes(content)
    return storage_key


def read_artifact_bytes(storage_key: str) -> bytes | None:
    """Read artifact bytes from private S3/MinIO or local storage (no silent fallback on S3)."""
    if ".." in storage_key or storage_key.startswith("/"):
        return None

    provider, endpoint, bucket, access_key, secret_key, region = _get_s3_config()
    if provider == "s3":
        if not (access_key and secret_key and bucket):
            return None
        from botocore.exceptions import ClientError

        s3 = _build_s3_client(endpoint, access_key, secret_key, region)
        try:
            obj = s3.get_object(Bucket=bucket, Key=storage_key)
            return obj["Body"].read()
        except ClientError:
            return None

    target_path = _local_storage_dir() / storage_key
    if target_path.exists():
        return target_path.read_bytes()
    return None


def delete_artifact_bytes(storage_key: str) -> bool:
    if ".." in storage_key or storage_key.startswith("/"):
        return False
    provider, endpoint, bucket, access_key, secret_key, region = _get_s3_config()
    if provider == "s3":
        if not (access_key and secret_key and bucket):
            return False
        s3 = _build_s3_client(endpoint, access_key, secret_key, region)
        s3.delete_object(Bucket=bucket, Key=storage_key)
        return True
    target_path = _local_storage_dir() / storage_key
    if target_path.exists():
        target_path.unlink()
        return True
    return False


def generate_frozen_pdf_report(snapshot: Dict[str, Any]) -> tuple[bytes, str]:
    """Render a deterministic, selectable-text PDF (Appendix C & D) from a frozen snapshot."""
    buf = io.BytesIO()
    brand = snapshot.get("brand_profile") or {}
    title_text = brand.get("agency_name") or "Website Audit"
    accent_hex = str(brand.get("accent_hex") or "#172A40")
    try:
        header_color = colors.HexColor(accent_hex)
    except Exception:
        header_color = colors.HexColor("#172A40")

    doc = SimpleDocTemplate(buf, pagesize=letter, title=f"{title_text} — Technical Audit Report")
    styles = getSampleStyleSheet()
    story: List[Any] = []

    story.append(Paragraph(f"{title_text} — Technical Audit Report", styles["Title"]))
    story.append(Spacer(1, 10))
    story.append(
        Paragraph(
            f"Target: {snapshot.get('target_url', 'N/A')} | Mode: {snapshot.get('mode', 'public')} | "
            f"Run ID: {snapshot.get('scan_run_id', '')} | Formula: v{snapshot.get('formula_version', '1.0.0')}",
            styles["Normal"],
        )
    )
    story.append(
        Paragraph(
            f"Generated UTC: {datetime.now(timezone.utc).isoformat()} | State: {snapshot.get('state', 'completed')}",
            styles["Normal"],
        )
    )
    story.append(Spacer(1, 12))

    story.append(Paragraph("Executive Summary", styles["Heading2"]))
    cov = snapshot.get("coverage_pct")
    score = snapshot.get("risk_score")
    cov_text = f"{cov:.2f}%" if isinstance(cov, (int, float)) else "not_applicable"
    score_text = f"{score:.2f} / 100" if isinstance(score, (int, float)) else "insufficient_evidence"
    story.append(
        Paragraph(
            f"Measured Score: {score_text} | Independent Coverage: {cov_text}. "
            "An audit score is a summary aid and not a security certification or guarantee.",
            styles["Normal"],
        )
    )
    story.append(Spacer(1, 10))

    story.append(Paragraph("Scope & Methodology", styles["Heading2"]))
    story.append(
        Paragraph(
            f"Scope Hash: {snapshot.get('scope_hash', 'N/A')} | Assets Discovered: {snapshot.get('assets_count', 0)}",
            styles["Normal"],
        )
    )
    story.append(Spacer(1, 10))

    story.append(Paragraph("Normalized Findings (Sanitized)", styles["Heading2"]))
    findings = snapshot.get("findings", [])
    if findings:
        table_data = [["Rule", "Severity", "Verification", "Confidence", "Title"]]
        for f in findings[:50]:
            table_data.append(
                [
                    str(f.get("rule_id", ""))[:18],
                    str(f.get("severity", "")),
                    str(f.get("verification", "")),
                    str(f.get("confidence", "")),
                    str(f.get("title", ""))[:55],
                ]
            )
        tbl = Table(table_data, repeatRows=1)
        tbl.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), header_color),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("GRID", (0, 0), (-1, -1), 0.5, colors.grey),
                    ("FONTSIZE", (0, 0), (-1, -1), 8),
                ]
            )
        )
        story.append(tbl)
    else:
        story.append(Paragraph("No issue detected by configured checks.", styles["Normal"]))
    story.append(Spacer(1, 12))

    story.append(Paragraph("Appendix D — Product Limitations & Honest Claims", styles["Heading2"]))
    limitations = [
        "Public URL scans observe externally accessible behavior only and cannot inspect private database policies or source code.",
        "Automated scanners can produce false positives and false negatives.",
        "Automated accessibility observations do not establish full WCAG 2.2 conformance.",
        "Lab performance observations vary with network, device, and origin load.",
        "No point-in-time scan guarantees future security or continuous availability.",
    ]
    for item in limitations:
        story.append(Paragraph(f"- {item}", styles["Normal"]))
    if brand.get("footer_disclaimer"):
        story.append(Spacer(1, 8))
        story.append(Paragraph(str(brand["footer_disclaimer"])[:500], styles["Normal"]))

    doc.build(story)
    pdf_bytes = buf.getvalue()
    sha256 = hashlib.sha256(pdf_bytes).hexdigest()
    return pdf_bytes, sha256
