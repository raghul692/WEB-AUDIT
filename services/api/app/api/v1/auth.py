"""Hardened Authentication, Session Rotation, CSRF, MFA, Email Verify, Password Reset & OAuth Routes."""

from __future__ import annotations

import base64
import hashlib
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional
from urllib.parse import urlencode

import httpx
import pyotp
from fastapi import APIRouter, Body, Depends, HTTPException, Request, Response, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.dependencies import (
    ActiveMembership,
    get_current_membership,
    get_current_user,
    get_current_user_id,
    get_db,
)
from app.core.security import (
    constant_time_equals,
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password,
    hash_token,
    verify_password,
)
from app.db.rls import set_rls_context, workspace_slug_exists
from app.models.auth_security import (
    EmailVerificationToken,
    MfaEnrollment,
    MfaRecoveryCode,
    OAuthStateNonce,
    PasswordResetToken,
    RevokedToken,
    UserSession,
)
from app.models.membership import Membership
from app.models.user import User
from app.models.workspace import Workspace
from app.schemas.auth import (
    ForgotPasswordRequest,
    GoogleAuthCallbackResponse,
    GoogleAuthUrlResponse,
    GoogleCallbackRequest,
    MfaVerifyRequest,
    RefreshTokenRequest,
    ResetPasswordRequest,
    TokenResponse,
    UserPreferencesUpdate,
    UserRegister,
    UserResponse,
    VerifyEmailRequest,
)
from app.services.csrf import clear_csrf_cookie, issue_csrf_cookie, verify_csrf_if_cookie_auth
from app.services.email import send_email
from app.services.rate_limit import check_rate_limit
from app.services.secret_broker import decrypt_secret, encrypt_secret
from app.services.session_revocation import revoke_sessions_and_jtis, revoke_user_sessions

router = APIRouter()


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _as_utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt


def _set_auth_cookies(response: Response, access_token: str, refresh_token: str) -> None:
    response.set_cookie(
        key="access_token",
        value=access_token,
        httponly=True,
        secure=settings.cookie_secure,
        samesite=settings.cookie_same_site,
        domain=settings.cookie_domain,
        path="/",
        max_age=settings.access_token_expire_minutes * 60,
    )
    response.set_cookie(
        key="refresh_token",
        value=refresh_token,
        httponly=True,
        secure=settings.cookie_secure,
        samesite=settings.cookie_same_site,
        domain=settings.cookie_domain,
        path="/",
        max_age=settings.refresh_token_expire_days * 86400,
    )
    issue_csrf_cookie(response)


async def _create_session_tokens(
    db: AsyncSession,
    user: User,
    workspace_id: uuid.UUID,
    role: str,
    family_id: Optional[uuid.UUID] = None,
) -> tuple[str, str]:
    access_jti = str(uuid.uuid4())
    refresh_jti = str(uuid.uuid4())
    access_token = create_access_token(
        {"sub": str(user.id), "email": user.email, "role": role, "workspace_id": str(workspace_id)},
        jti=access_jti,
    )
    refresh_token = create_refresh_token(
        {"sub": str(user.id), "workspace_id": str(workspace_id)},
        jti=refresh_jti,
    )
    db.add(
        UserSession(
            id=uuid.uuid4(),
            user_id=user.id,
            workspace_id=workspace_id,
            family_id=family_id or uuid.uuid4(),
            refresh_token_hash=hash_token(refresh_token),
            access_jti=access_jti,
            expires_at=_utc_now() + timedelta(days=settings.refresh_token_expire_days),
        )
    )
    await db.flush()
    return access_token, refresh_token


async def _verify_mfa_code_or_recovery(db: AsyncSession, user_id: uuid.UUID, code: Optional[str]) -> bool:
    enrollment = (
        await db.execute(
            select(MfaEnrollment).where(MfaEnrollment.user_id == user_id, MfaEnrollment.verified.is_(True))
        )
    ).scalar_one_or_none()
    if not enrollment:
        return True
    if not code:
        return False
    secret = decrypt_secret(enrollment.encrypted_secret)
    if secret and pyotp.TOTP(secret).verify(code.strip(), valid_window=1):
        return True

    code_digest = hash_token(code.strip().upper())
    rec = (
        await db.execute(
            select(MfaRecoveryCode).where(
                MfaRecoveryCode.user_id == user_id,
                MfaRecoveryCode.code_hash == code_digest,
                MfaRecoveryCode.used_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if rec:
        rec.used_at = _utc_now()
        await db.flush()
        return True
    return False


async def _issue_email_verification(db: AsyncSession, user: User) -> str:
    raw = secrets.token_urlsafe(32)
    db.add(
        EmailVerificationToken(
            id=uuid.uuid4(),
            user_id=user.id,
            token_hash=hash_token(raw),
            expires_at=_utc_now() + timedelta(hours=24),
        )
    )
    await db.flush()
    verify_link = f"{settings.web_url.rstrip('/')}/verify-email?token={raw}"
    send_email(
        to_address=user.email,
        subject="Verify your Website Audit email address",
        body_text=f"Confirm your email address using this single-use link (24h TTL):\n\n{verify_link}\n",
        metadata={"purpose": "email_verification", "token": raw},
    )
    return raw


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
async def register(
    user_data: UserRegister,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    """Register a new user, dispatch verification email, and create their owner workspace."""
    client_ip = request.client.host if request.client else "unknown"
    check_rate_limit(f"auth:register:{client_ip}", max_requests=20, window_seconds=60)

    normalized_email = user_data.email.strip().lower()
    existing_user = (await db.execute(select(User).where(User.email == normalized_email))).scalar_one_or_none()
    if existing_user:
        # Generic message resists account-enumeration disclosure
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unable to complete registration with the provided details",
        )

    normalized_slug = user_data.workspace_slug.strip().lower()
    if await workspace_slug_exists(db, normalized_slug):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Workspace slug already taken")

    user_id = uuid.uuid4()
    ws_id = uuid.uuid4()
    await set_rls_context(db, user_id=user_id, workspace_id=ws_id)

    workspace = Workspace(id=ws_id, name=user_data.workspace_name.strip(), slug=normalized_slug, plan="free")
    db.add(workspace)
    await db.flush()

    user = User(id=user_id, email=normalized_email, password_hash=hash_password(user_data.password))
    db.add(user)
    await db.flush()

    db.add(Membership(id=uuid.uuid4(), workspace_id=workspace.id, user_id=user.id, role="owner"))
    await _issue_email_verification(db, user)
    access_token, refresh_token = await _create_session_tokens(db, user, workspace.id, "owner")
    await db.commit()

    _set_auth_cookies(response, access_token, refresh_token)
    return TokenResponse(access_token=access_token, refresh_token=refresh_token)


@router.post("/login", response_model=TokenResponse)
async def login(
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    """Authenticate via JSON or OAuth2 form, enforcing rate limit, active state, and MFA."""
    client_ip = request.client.host if request.client else "unknown"
    check_rate_limit(f"auth:login:{client_ip}", max_requests=30, window_seconds=60)

    content_type = request.headers.get("content-type", "")
    mfa_code: Optional[str] = None
    if "application/json" in content_type:
        body = await request.json()
        email = str(body.get("email") or body.get("username") or "").strip().lower()
        password = str(body.get("password") or "")
        mfa_code = body.get("mfa_code")
    else:
        form = await request.form()
        email = str(form.get("username") or form.get("email") or "").strip().lower()
        password = str(form.get("password") or "")
        mfa_raw = form.get("mfa_code")
        mfa_code = str(mfa_raw) if mfa_raw else None

    if not email or not password:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Email and password required")

    user = (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()
    if not user or not user.is_active or not verify_password(password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not await _verify_mfa_code_or_recovery(db, user.id, mfa_code):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "MFA_REQUIRED", "message": "Valid 6-digit authenticator or recovery code required"},
        )

    await set_rls_context(db, user_id=user.id)
    row = (
        await db.execute(
            select(Membership, Workspace)
            .join(Workspace, Membership.workspace_id == Workspace.id)
            .where(Membership.user_id == user.id)
            .order_by(Membership.created_at.asc())
        )
    ).first()
    if not row:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="User has no workspace access")

    membership, workspace = row
    if workspace.status == "suspended" and not user.is_platform_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "WORKSPACE_SUSPENDED", "message": "Workspace is suspended"},
        )

    access_token, refresh_token = await _create_session_tokens(db, user, workspace.id, membership.role)
    await db.commit()
    _set_auth_cookies(response, access_token, refresh_token)
    return TokenResponse(access_token=access_token, refresh_token=refresh_token)


@router.post("/refresh", response_model=TokenResponse)
async def refresh_token_endpoint(
    request: Request,
    response: Response,
    token_request: Optional[RefreshTokenRequest] = Body(default=None),
    db: AsyncSession = Depends(get_db),
):
    """Rotate refresh token with replay/family-reuse detection (RFC 9700)."""
    body_refresh = token_request.refresh_token if token_request and token_request.refresh_token else None
    if not body_refresh:
        verify_csrf_if_cookie_auth(request)
    raw_refresh = body_refresh or request.cookies.get("refresh_token")
    if not raw_refresh:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh token missing")

    payload = decode_token(raw_refresh)
    if not payload or payload.get("type") != "refresh":
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid refresh token")

    token_digest = hash_token(raw_refresh)
    sess = (
        await db.execute(select(UserSession).where(UserSession.refresh_token_hash == token_digest))
    ).scalar_one_or_none()
    if not sess:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh session not found")

    now = _utc_now()
    if sess.revoked_at is not None:
        # Refresh token reuse detected -> revoke entire family and associated access JTIs
        family_rows = (
            await db.execute(select(UserSession).where(UserSession.family_id == sess.family_id))
        ).scalars().all()
        await revoke_sessions_and_jtis(db, family_rows, reason="refresh_reuse", now=now)
        await db.commit()
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh token reuse detected")

    if _as_utc(sess.expires_at) < now:
        sess.revoked_at = now
        await db.commit()
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh token expired")

    user = (await db.execute(select(User).where(User.id == sess.user_id))).scalar_one_or_none()
    if not user or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Account inactive")

    await set_rls_context(db, user_id=user.id)
    mem_query = select(Membership).where(Membership.user_id == user.id)
    if sess.workspace_id:
        mem_query = mem_query.where(Membership.workspace_id == sess.workspace_id)
    membership = (await db.execute(mem_query.order_by(Membership.created_at.asc()))).scalars().first()
    if not membership:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Workspace membership revoked")

    sess.revoked_at = now
    sess.last_used_at = now
    access_token, new_refresh = await _create_session_tokens(
        db, user, membership.workspace_id, membership.role, family_id=sess.family_id
    )
    await db.commit()
    _set_auth_cookies(response, access_token, new_refresh)
    return TokenResponse(access_token=access_token, refresh_token=new_refresh)


@router.post("/logout")
async def logout(
    response: Response,
    request: Request,
    db: AsyncSession = Depends(get_db),
    current_user: Optional[dict] = Depends(get_current_user),
):
    """Revoke active access JTI and refresh session server-side, then clear cookies."""
    verify_csrf_if_cookie_auth(request)
    now = _utc_now()
    if current_user and current_user.get("jti"):
        jti = str(current_user["jti"])
        if not (await db.execute(select(RevokedToken).where(RevokedToken.jti == jti))).scalar_one_or_none():
            exp_ts = current_user.get("exp")
            expires_at = datetime.fromtimestamp(exp_ts, tz=timezone.utc) if exp_ts else now + timedelta(hours=1)
            db.add(
                RevokedToken(
                    jti=jti,
                    user_id=uuid.UUID(str(current_user["sub"])) if current_user.get("sub") else None,
                    reason="logout",
                    expires_at=expires_at,
                )
            )
    refresh_cookie = request.cookies.get("refresh_token")
    if refresh_cookie:
        sess = (
            await db.execute(
                select(UserSession).where(UserSession.refresh_token_hash == hash_token(refresh_cookie))
            )
        ).scalar_one_or_none()
        if sess:
            sess.revoked_at = now
    await db.commit()

    response.delete_cookie(key="access_token", domain=settings.cookie_domain, path="/")
    response.delete_cookie(key="refresh_token", domain=settings.cookie_domain, path="/")
    clear_csrf_cookie(response)
    return {"detail": "Logged out successfully"}


def _build_user_response(user: User, workspace: Workspace, role: str) -> UserResponse:
    ws_settings = dict(workspace.settings or {})
    return UserResponse(
        id=user.id,
        email=user.email,
        display_name=user.display_name,
        role=role,
        workspace_id=workspace.id,
        workspace_name=workspace.name,
        workspace_slug=workspace.slug,
        workspace_status=workspace.status,
        workspace_data_region=workspace.data_region,
        workspace_require_mfa=bool(ws_settings.get("require_mfa", False)),
        workspace_enforce_sso=bool(ws_settings.get("enforce_sso", False)),
        email_verified=bool(user.is_verified),
        mfa_enabled=bool(user.mfa_enabled),
        is_platform_admin=bool(user.is_platform_admin),
        scan_deep_enabled=bool(settings.scan_deep_enabled),
        preferences=dict(user.preferences or {}),
    )


@router.get("/me", response_model=UserResponse)
async def get_current_user_info(
    membership: ActiveMembership = Depends(get_current_membership),
    db: AsyncSession = Depends(get_db),
):
    """Get current authenticated user profile and active workspace."""
    user = (await db.execute(select(User).where(User.id == membership.user_id))).scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    workspace = (await db.execute(select(Workspace).where(Workspace.id == membership.workspace_id))).scalar_one()
    return _build_user_response(user, workspace, membership.role)


@router.patch("/me/preferences", response_model=UserResponse)
async def update_current_user_preferences(
    payload: UserPreferencesUpdate,
    membership: ActiveMembership = Depends(get_current_membership),
    db: AsyncSession = Depends(get_db),
):
    """Persist personal account display and notification preferences."""
    user = (await db.execute(select(User).where(User.id == membership.user_id))).scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    workspace = (await db.execute(select(Workspace).where(Workspace.id == membership.workspace_id))).scalar_one()

    prefs = dict(user.preferences or {})
    if payload.display_name is not None:
        user.display_name = payload.display_name.strip() or None
    if payload.timezone is not None:
        prefs["timezone"] = payload.timezone
    if payload.landing_route is not None:
        prefs["landing_route"] = payload.landing_route
    if payload.critical_alerts is not None:
        prefs["critical_alerts"] = payload.critical_alerts
    if payload.scan_digest is not None:
        prefs["scan_digest"] = payload.scan_digest
    user.preferences = prefs
    await db.commit()
    await db.refresh(user)
    return _build_user_response(user, workspace, membership.role)


@router.post("/forgot-password")
async def forgot_password(
    payload: ForgotPasswordRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """Non-enumerating password reset dispatch (15-min single-use hashed token)."""
    client_ip = request.client.host if request.client else "unknown"
    check_rate_limit(f"auth:forgot:{client_ip}", max_requests=10, window_seconds=300)

    email = payload.email.strip().lower()
    user = (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()
    if user and user.is_active:
        raw = secrets.token_urlsafe(32)
        db.add(
            PasswordResetToken(
                id=uuid.uuid4(),
                user_id=user.id,
                token_hash=hash_token(raw),
                expires_at=_utc_now() + timedelta(minutes=15),
            )
        )
        await db.commit()
        reset_link = f"{settings.web_url.rstrip('/')}/forgot-password?token={raw}"
        send_email(
            to_address=user.email,
            subject="Reset your Website Audit password",
            body_text=f"Reset your password (single-use, 15m TTL):\n\n{reset_link}\n",
            metadata={"purpose": "password_reset", "token": raw},
        )
    return {"message": "If an account exists for that email, a reset link has been sent."}


@router.post("/reset-password")
async def reset_password(
    payload: ResetPasswordRequest,
    db: AsyncSession = Depends(get_db),
):
    """Consume single-use password reset token and revoke all existing user sessions."""
    now = _utc_now()
    rec = (
        await db.execute(
            select(PasswordResetToken).where(PasswordResetToken.token_hash == hash_token(payload.token))
        )
    ).scalar_one_or_none()
    if not rec or rec.used_at is not None or _as_utc(rec.expires_at) < now:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid or expired reset token")

    user = (await db.execute(select(User).where(User.id == rec.user_id))).scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid reset token")

    rec.used_at = now
    user.password_hash = hash_password(payload.new_password)
    await revoke_user_sessions(db, user.id, reason="password_reset")
    await db.commit()
    return {"reset": True}


@router.post("/verify-email")
async def verify_email(
    payload: VerifyEmailRequest,
    db: AsyncSession = Depends(get_db),
):
    """Verify user email address from single-use hashed token."""
    now = _utc_now()
    rec = (
        await db.execute(
            select(EmailVerificationToken).where(EmailVerificationToken.token_hash == hash_token(payload.token))
        )
    ).scalar_one_or_none()
    if not rec or rec.used_at is not None or _as_utc(rec.expires_at) < now:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid or expired verification token")

    user = (await db.execute(select(User).where(User.id == rec.user_id))).scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="User not found")

    rec.used_at = now
    user.is_verified = True
    user.email_verified_at = now
    await db.commit()
    return {"verified": True}


@router.post("/resend-verification")
async def resend_verification(
    db: AsyncSession = Depends(get_db),
    current_user_id: uuid.UUID = Depends(get_current_user_id),
):
    user = (await db.execute(select(User).where(User.id == current_user_id))).scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    if user.is_verified:
        return {"verified": True, "sent": False}
    await _issue_email_verification(db, user)
    await db.commit()
    return {"verified": False, "sent": True}


@router.post("/mfa/enroll")
async def mfa_enroll(
    db: AsyncSession = Depends(get_db),
    current_user_id: uuid.UUID = Depends(get_current_user_id),
):
    """Create/rotate pending TOTP secret (encrypted at rest) and return provisioning URI."""
    user = (await db.execute(select(User).where(User.id == current_user_id))).scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    secret = pyotp.random_base32()
    existing = (await db.execute(select(MfaEnrollment).where(MfaEnrollment.user_id == user.id))).scalar_one_or_none()
    if existing:
        existing.encrypted_secret = encrypt_secret(secret)
        existing.verified = False
    else:
        db.add(MfaEnrollment(id=uuid.uuid4(), user_id=user.id, encrypted_secret=encrypt_secret(secret), verified=False))
    await db.commit()

    totp = pyotp.TOTP(secret)
    uri = totp.provisioning_uri(name=user.email, issuer_name="Website Audit")
    return {"secret": secret, "otpauth_uri": uri, "verified": False}


@router.post("/mfa/verify")
async def mfa_verify_and_enable(
    payload: MfaVerifyRequest,
    db: AsyncSession = Depends(get_db),
    current_user_id: uuid.UUID = Depends(get_current_user_id),
):
    """Confirm TOTP enrollment and issue single-use recovery codes (shown once only)."""
    enrollment = (
        await db.execute(select(MfaEnrollment).where(MfaEnrollment.user_id == current_user_id))
    ).scalar_one_or_none()
    if not enrollment:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Start MFA enrollment first")

    secret = decrypt_secret(enrollment.encrypted_secret)
    if not secret or not pyotp.TOTP(secret).verify(payload.code.strip(), valid_window=1):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid authenticator code")

    enrollment.verified = True
    enrollment.enrolled_at = _utc_now()
    user = (await db.execute(select(User).where(User.id == current_user_id))).scalar_one()
    user.mfa_enabled = True

    old_codes = (await db.execute(select(MfaRecoveryCode).where(MfaRecoveryCode.user_id == user.id))).scalars().all()
    for c in old_codes:
        await db.delete(c)

    plain_codes: list[str] = []
    for _ in range(8):
        code = f"{secrets.token_hex(2).upper()}-{secrets.token_hex(2).upper()}"
        plain_codes.append(code)
        db.add(MfaRecoveryCode(id=uuid.uuid4(), user_id=user.id, code_hash=hash_token(code)))

    await revoke_user_sessions(db, user.id, reason="mfa_enabled")
    await db.commit()
    return {"mfa_enabled": True, "recovery_codes": plain_codes}


@router.delete("/mfa")
async def mfa_disable(
    payload: MfaVerifyRequest,
    db: AsyncSession = Depends(get_db),
    current_user_id: uuid.UUID = Depends(get_current_user_id),
):
    """Disable MFA only after verifying an active TOTP or recovery code."""
    if not await _verify_mfa_code_or_recovery(db, current_user_id, payload.code):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Invalid MFA code")

    enrollment = (
        await db.execute(select(MfaEnrollment).where(MfaEnrollment.user_id == current_user_id))
    ).scalar_one_or_none()
    if enrollment:
        await db.delete(enrollment)
    user = (await db.execute(select(User).where(User.id == current_user_id))).scalar_one()
    user.mfa_enabled = False
    await revoke_user_sessions(db, user.id, reason="mfa_disabled")
    await db.commit()
    return {"mfa_enabled": False}


def _require_google_oauth_config() -> tuple[str, str, str]:
    if not settings.google_client_id or not settings.google_client_secret:
        raise HTTPException(
            status_code=status.HTTP_501_NOT_IMPLEMENTED,
            detail={
                "code": "GOOGLE_OAUTH_NOT_CONFIGURED",
                "message": "Google OAuth credentials (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET) are not configured.",
            },
        )
    if settings.google_redirect_uri not in settings.allowed_oauth_redirect_uris:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Configured GOOGLE_REDIRECT_URI is not in ALLOWED_OAUTH_REDIRECT_URIS",
        )
    return settings.google_client_id, settings.google_client_secret, settings.google_redirect_uri


def _generate_pkce_pair() -> tuple[str, str]:
    verifier = secrets.token_urlsafe(48)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode("ascii")).digest()).rstrip(b"=").decode("ascii")
    return verifier, challenge


async def _fetch_google_userinfo(
    code: str,
    client_id: str,
    client_secret: str,
    redirect_uri: str,
    code_verifier: str,
) -> dict:
    async with httpx.AsyncClient(timeout=15.0) as client:
        token_resp = await client.post(
            "https://oauth2.googleapis.com/token",
            data={
                "code": code,
                "client_id": client_id,
                "client_secret": client_secret,
                "redirect_uri": redirect_uri,
                "code_verifier": code_verifier,
                "grant_type": "authorization_code",
            },
        )
        if token_resp.status_code != 200:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Google token exchange failed")
        access_token = token_resp.json().get("access_token")
        if not access_token:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Google access token missing")

        user_resp = await client.get(
            "https://openidconnect.googleapis.com/v1/userinfo",
            headers={"Authorization": f"Bearer {access_token}"},
        )
        if user_resp.status_code != 200:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Failed to retrieve Google profile")
        return user_resp.json()


async def _find_or_provision_google_user(
    db: AsyncSession, email: str, display_name: Optional[str]
) -> tuple[User, Workspace, Membership]:
    user = (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()
    if user:
        await set_rls_context(db, user_id=user.id)
        row = (
            await db.execute(
                select(Membership, Workspace)
                .join(Workspace, Membership.workspace_id == Workspace.id)
                .where(Membership.user_id == user.id)
                .order_by(Membership.created_at.asc())
            )
        ).first()
        if row:
            return user, row[1], row[0]

    user_id = user.id if user else uuid.uuid4()
    ws_id = uuid.uuid4()
    await set_rls_context(db, user_id=user_id, workspace_id=ws_id)
    slug_base = email.split("@", 1)[0].lower().replace(".", "-")[:40] or "workspace"
    ws_name = f"{display_name or slug_base}'s Workspace"
    workspace = Workspace(id=ws_id, name=ws_name, slug=f"{slug_base}-{ws_id.hex[:6]}", plan="free")
    db.add(workspace)
    await db.flush()

    if not user:
        user = User(
            id=user_id,
            email=email,
            password_hash=hash_password(secrets.token_urlsafe(32)),
            display_name=display_name,
            is_verified=True,
            email_verified_at=_utc_now(),
        )
        db.add(user)
        await db.flush()

    membership = Membership(id=uuid.uuid4(), workspace_id=workspace.id, user_id=user.id, role="owner")
    db.add(membership)
    await db.flush()
    return user, workspace, membership


@router.get("/google/url", response_model=GoogleAuthUrlResponse)
async def get_google_oauth_url(db: AsyncSession = Depends(get_db)):
    """Return Google OAuth2 authorization URL with server-stored single-use state + PKCE."""
    client_id, _, redirect_uri = _require_google_oauth_config()
    raw_state = secrets.token_urlsafe(32)
    verifier, challenge = _generate_pkce_pair()
    db.add(
        OAuthStateNonce(
            id=uuid.uuid4(),
            state_hash=hash_token(raw_state),
            code_verifier=encrypt_secret(verifier),
            redirect_uri=redirect_uri,
            expires_at=_utc_now() + timedelta(minutes=10),
        )
    )
    await db.commit()

    params = urlencode(
        {
            "client_id": client_id,
            "redirect_uri": redirect_uri,
            "response_type": "code",
            "scope": "openid email profile",
            "state": raw_state,
            "code_challenge": challenge,
            "code_challenge_method": "S256",
            "access_type": "offline",
            "prompt": "select_account",
        }
    )
    return GoogleAuthUrlResponse(url=f"https://accounts.google.com/o/oauth2/v2/auth?{params}", state=raw_state)


@router.post("/google/callback", response_model=GoogleAuthCallbackResponse)
async def google_oauth_callback(
    payload: GoogleCallbackRequest,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    """Exchange Google auth code using mandatory single-use state + PKCE verification."""
    client_id, client_secret, redirect_uri = _require_google_oauth_config()
    now = _utc_now()
    state_hash = hash_token(payload.state)
    nonce_row = (
        await db.execute(select(OAuthStateNonce).where(OAuthStateNonce.state_hash == state_hash))
    ).scalar_one_or_none()
    if (
        not nonce_row
        or not constant_time_equals(nonce_row.state_hash, state_hash)
        or nonce_row.consumed_at is not None
        or _as_utc(nonce_row.expires_at) < now
        or nonce_row.redirect_uri != redirect_uri
    ):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid, expired, or replayed OAuth state")

    nonce_row.consumed_at = now
    await db.flush()
    verifier = decrypt_secret(nonce_row.code_verifier) or ""
    profile = await _fetch_google_userinfo(payload.code, client_id, client_secret, redirect_uri, verifier)
    email = (profile.get("email") or "").strip().lower()
    if not email or profile.get("email_verified") is False:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Verified Google email required")

    user, workspace, membership = await _find_or_provision_google_user(db, email, profile.get("name"))
    access_token, refresh_token = await _create_session_tokens(db, user, workspace.id, membership.role)
    await db.commit()
    _set_auth_cookies(response, access_token, refresh_token)

    user_dto = UserResponse(
        id=user.id,
        email=user.email,
        role=membership.role,
        workspace_id=workspace.id,
        workspace_name=workspace.name,
        workspace_slug=workspace.slug,
        workspace_status=workspace.status,
        email_verified=bool(user.is_verified),
        mfa_enabled=bool(user.mfa_enabled),
        is_platform_admin=bool(user.is_platform_admin),
    )
    return GoogleAuthCallbackResponse(
        access_token=access_token,
        refresh_token=refresh_token,
        user=user_dto,
        workspace={"id": str(workspace.id), "name": workspace.name, "slug": workspace.slug},
    )
