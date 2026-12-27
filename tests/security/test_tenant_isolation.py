"""Security Release Gate: Multi-Tenant Isolation, IDOR & Live PostgreSQL RLS Tests."""

from __future__ import annotations

import os
import tempfile
import uuid
from pathlib import Path
import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.dependencies import get_db
from app.db.base import Base
from app.db.rls import clear_rls_context, set_rls_context
from app.main import app as fastapi_app
import app.models  # noqa: F401


def _effective_db_url() -> str:
    url = os.environ.get("DATABASE_URL", "")
    if url.startswith("postgresql"):
        return url
    return f"sqlite+aiosqlite:///{(Path(tempfile.gettempdir()) / 'website_audit_test_tenant_iso.db').as_posix()}"


@pytest.fixture
async def iso_client():
    db_url = _effective_db_url()
    is_postgres = db_url.startswith("postgresql")
    engine = create_async_engine(db_url, echo=False)
    if not is_postgres:
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.drop_all)
            await conn.run_sync(Base.metadata.create_all)
    maker = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)

    async def _override():
        async with maker() as session:
            try:
                yield session
            finally:
                await clear_rls_context(session)
                await session.close()

    fastapi_app.dependency_overrides[get_db] = _override
    async with AsyncClient(transport=ASGITransport(app=fastapi_app), base_url="http://test") as ac:
        yield ac, maker, is_postgres
    fastapi_app.dependency_overrides.clear()
    if not is_postgres:
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.drop_all)
    await engine.dispose()


async def _register_and_login(client: AsyncClient, email: str, slug: str) -> dict:
    reg = await client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "password": "StrongPassword!123",
            "workspace_name": f"Workspace {slug}",
            "workspace_slug": slug,
        },
    )
    assert reg.status_code == 201, reg.text
    token = reg.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


@pytest.mark.asyncio
async def test_workspace_a_cannot_access_workspace_b_resources(iso_client):
    client, _, _ = iso_client
    suffix = uuid.uuid4().hex[:8]
    headers_a = await _register_and_login(client, f"owner-a-{suffix}@example.com", f"tenant-a-{suffix}")
    headers_b = await _register_and_login(client, f"owner-b-{suffix}@example.com", f"tenant-b-{suffix}")

    proj_b = await client.post("/api/v1/projects", json={"name": f"B Project {suffix}"}, headers=headers_b)
    assert proj_b.status_code == 201, proj_b.text
    proj_b_id = proj_b.json()["id"]

    tgt_b = await client.post(
        f"/api/v1/projects/{proj_b_id}/targets",
        json={"url": "https://example.com"},
        headers=headers_b,
    )
    assert tgt_b.status_code == 201, tgt_b.text
    tgt_b_id = tgt_b.json()["id"]

    scan_b = await client.post(
        f"/api/v1/targets/{tgt_b_id}/scans",
        json={"mode": "public", "confirmation": {"authorized": True}},
        headers={**headers_b, "Idempotency-Key": f"b-scan-{suffix}"},
    )
    assert scan_b.status_code == 202, scan_b.text
    scan_b_id = scan_b.json()["id"]

    rep_b = await client.post(f"/api/v1/scans/{scan_b_id}/reports", headers=headers_b)
    assert rep_b.status_code == 201, rep_b.text
    rep_b_id = rep_b.json()["id"]

    ws_b_id = proj_b.json()["workspace_id"]
    forged_headers = {**headers_a, "X-Workspace-ID": ws_b_id}

    assert (await client.get(f"/api/v1/projects/{proj_b_id}", headers=headers_a)).status_code == 404
    assert (await client.patch(f"/api/v1/projects/{proj_b_id}", json={"name": "Hijacked"}, headers=headers_a)).status_code == 404
    assert (await client.get(f"/api/v1/targets/{tgt_b_id}", headers=headers_a)).status_code == 404
    assert (await client.get(f"/api/v1/scans/{scan_b_id}", headers=headers_a)).status_code == 404
    assert (await client.post(f"/api/v1/scans/{scan_b_id}/cancel", headers=headers_a)).status_code == 404
    assert (await client.get(f"/api/v1/reports/{rep_b_id}", headers=headers_a)).status_code == 404
    assert (await client.get(f"/api/v1/reports/{rep_b_id}/download", headers=headers_a)).status_code == 404
    assert (await client.delete(f"/api/v1/reports/{rep_b_id}", headers=headers_a)).status_code == 404
    assert (await client.get(f"/api/v1/projects/{proj_b_id}", headers=forged_headers)).status_code == 403


@pytest.mark.asyncio
async def test_transaction_local_rls_never_leaks_across_pooled_sessions(iso_client):
    client, maker, is_postgres = iso_client
    suffix = uuid.uuid4().hex[:8]
    headers_a = await _register_and_login(client, f"rls-a-{suffix}@example.com", f"rls-a-{suffix}")
    headers_b = await _register_and_login(client, f"rls-b-{suffix}@example.com", f"rls-b-{suffix}")

    pa = (await client.post("/api/v1/projects", json={"name": f"RLS A {suffix}"}, headers=headers_a)).json()
    pb = (await client.post("/api/v1/projects", json={"name": f"RLS B {suffix}"}, headers=headers_b)).json()
    ws_a_id, proj_a_id = uuid.UUID(pa["workspace_id"]), uuid.UUID(pa["id"])
    ws_b_id, proj_b_id = uuid.UUID(pb["workspace_id"]), uuid.UUID(pb["id"])

    if not is_postgres:
        async with maker() as s1:
            await set_rls_context(s1, user_id=None, workspace_id=ws_a_id)
            await clear_rls_context(s1)
            assert s1.is_active
        return

    # Provision non-superuser role for strict PostgreSQL 16 RLS proof
    async with maker() as admin_sess:
        await admin_sess.execute(
            text(
                "DO $$ BEGIN "
                "IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'rls_verifier') THEN "
                "CREATE ROLE rls_verifier NOLOGIN NOSUPERUSER NOBYPASSRLS; "
                "END IF; "
                "END $$;"
            )
        )
        await admin_sess.execute(text("GRANT USAGE ON SCHEMA public TO rls_verifier"))
        await admin_sess.execute(text("GRANT SELECT, INSERT, UPDATE, DELETE ON projects TO rls_verifier"))
        await admin_sess.commit()

    # Session 1 bound strictly to Workspace A sees ONLY Workspace A (even without WHERE clause)
    async with maker() as s1:
        await s1.execute(text("SET LOCAL ROLE rls_verifier"))
        await set_rls_context(s1, workspace_id=ws_a_id)
        rows = (await s1.execute(text("SELECT id FROM projects"))).scalars().all()
        assert proj_a_id in rows
        assert proj_b_id not in rows

        # Cross-tenant INSERT under Workspace A RLS context MUST fail at PostgreSQL RLS layer
        with pytest.raises(DBAPIError):
            await s1.execute(
                text("INSERT INTO projects (id, workspace_id, name, slug) VALUES (:id, :ws, 'Blocked', :slug)"),
                {"id": uuid.uuid4(), "ws": ws_b_id, "slug": f"blocked-{suffix}"},
            )
        await s1.rollback()

    # Session 2 reusing the async connection pool without GUC MUST see zero rows (no leakage!)
    async with maker() as s2:
        await s2.execute(text("SET LOCAL ROLE rls_verifier"))
        rows_after = (await s2.execute(text("SELECT id FROM projects"))).scalars().all()
        assert rows_after == []
        await s2.rollback()
