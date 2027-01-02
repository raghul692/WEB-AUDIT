"""Private S3/MinIO and local artifact storage helpers (fail-closed on S3 errors)."""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any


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
    """Delete artifact bytes from private S3/MinIO or local storage."""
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
