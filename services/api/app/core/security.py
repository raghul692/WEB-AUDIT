"""Authentication, password hashing, JWT tokens with jti, and RBAC helpers."""

from __future__ import annotations

import hashlib
import hmac
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

import jwt
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import OAuth2PasswordBearer
from jwt import PyJWTError
from passlib.context import CryptContext

from app.core.config import settings

pwd_context = CryptContext(
    schemes=["bcrypt"],
    deprecated="auto",
    bcrypt__rounds=settings.bcrypt_rounds,
)
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/v1/auth/login", auto_error=False)


def hash_password(password: str) -> str:
    """Hash a password using bcrypt with configured rounds."""
    return pwd_context.hash(password)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verify a plain password against a bcrypt hash."""
    return pwd_context.verify(plain_password, hashed_password)


def hash_token(token: str) -> str:
    """One-way SHA-256 hash for opaque tokens, API keys, passphrases, and proofs."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def constant_time_equals(left: str, right: str) -> bool:
    """Constant-time string comparison resisting timing side channels."""
    return hmac.compare_digest(left.encode("utf-8"), right.encode("utf-8"))


def generate_api_key_secret() -> tuple[str, str, str]:
    """Generate (prefix, plaintext_secret, sha256_hash)."""
    raw = secrets.token_urlsafe(32)
    prefix = f"wa_{raw[:8]}"
    full_secret = f"{prefix}_{raw[8:]}"
    return prefix, full_secret, hash_token(full_secret)


def create_access_token(
    data: Dict[str, Any],
    expires_delta: Optional[timedelta] = None,
    jti: Optional[str] = None,
) -> str:
    """Create a JWT access token carrying a unique jti for revocation."""
    to_encode = data.copy()
    expire = datetime.now(timezone.utc) + (
        expires_delta or timedelta(minutes=settings.access_token_expire_minutes)
    )
    to_encode.update(
        {
            "exp": expire,
            "iat": datetime.now(timezone.utc),
            "jti": jti or str(uuid.uuid4()),
            "type": "access",
        }
    )
    return jwt.encode(to_encode, settings.secret_key, algorithm=settings.jwt_algorithm)


def create_refresh_token(data: Dict[str, Any], jti: Optional[str] = None) -> str:
    """Create a JWT refresh token carrying a unique jti for rotation."""
    to_encode = data.copy()
    expire = datetime.now(timezone.utc) + timedelta(days=settings.refresh_token_expire_days)
    to_encode.update(
        {
            "exp": expire,
            "iat": datetime.now(timezone.utc),
            "jti": jti or str(uuid.uuid4()),
            "type": "refresh",
        }
    )
    return jwt.encode(to_encode, settings.secret_key, algorithm=settings.jwt_algorithm)


_ALLOWED_JWT_ALGORITHMS = {"HS256", "HS384", "HS512"}


def decode_token(token: str) -> Optional[Dict[str, Any]]:
    """Decode and validate a JWT token with explicit algorithm and required claims."""
    alg = (settings.jwt_algorithm or "").strip()
    if alg not in _ALLOWED_JWT_ALGORITHMS:
        return None
    try:
        payload = jwt.decode(
            token,
            settings.secret_key,
            algorithms=[alg],
            options={"require": ["exp", "iat", "jti"]},
        )
    except PyJWTError:
        return None
    jti = payload.get("jti")
    if not isinstance(jti, str) or not jti.strip():
        return None
    return payload


def extract_bearer_or_cookie_token(
    request: Request,
    bearer_token: Optional[str] = Depends(oauth2_scheme),
) -> Optional[str]:
    """Extract JWT from Authorization header or HttpOnly access_token cookie."""
    if bearer_token:
        return bearer_token
    cookie_token = request.cookies.get("access_token")
    return cookie_token or None


def require_role(allowed_roles: List[str]):
    """Dependency factory enforcing authentication and active workspace RBAC."""
    from app.core.dependencies import get_current_membership

    async def role_checker(membership=Depends(get_current_membership)) -> Dict[str, Any]:
        if membership.role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Insufficient workspace permissions",
            )
        return {
            "sub": str(membership.user_id),
            "workspace_id": str(membership.workspace_id),
            "role": membership.role,
        }

    return role_checker
