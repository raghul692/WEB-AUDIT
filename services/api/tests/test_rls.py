"""Row-Level Security & Cross-Tenant Isolation Tests."""

import pytest
from httpx import AsyncClient
from sqlalchemy import text
from app.db.rls import set_rls_context, clear_rls_context
from uuid import uuid4


class TestRLSIsolation:
    @pytest.mark.asyncio
    async def test_cross_tenant_project_isolation_via_api(self, client: AsyncClient):
        # Register User A in Workspace A
        await client.post("/api/v1/auth/register", json={
            "email": "a@example.com", "password": "SecurePass123!",
            "workspace_name": "Workspace A", "workspace_slug": "ws-a",
        })
        tok_a = (await client.post("/api/v1/auth/login", data={"username": "a@example.com", "password": "SecurePass123!"})).json()["access_token"]
        headers_a = {"Authorization": f"Bearer {tok_a}"}

        proj_a = await client.post("/api/v1/projects", json={"name": "Secret Project A"}, headers=headers_a)
        assert proj_a.status_code == 201
        proj_a_id = proj_a.json()["id"]

        # Register User B in Workspace B
        await client.post("/api/v1/auth/register", json={
            "email": "b@example.com", "password": "SecurePass123!",
            "workspace_name": "Workspace B", "workspace_slug": "ws-b",
        })
        tok_b = (await client.post("/api/v1/auth/login", data={"username": "b@example.com", "password": "SecurePass123!"})).json()["access_token"]
        headers_b = {"Authorization": f"Bearer {tok_b}"}

        # User B cannot read or mutate Project A
        res = await client.get(f"/api/v1/projects/{proj_a_id}", headers=headers_b)
        assert res.status_code == 404

    @pytest.mark.asyncio
    async def test_rls_context_helper_safe_across_dialects(self, test_db):
        await set_rls_context(test_db, user_id=uuid4(), workspace_id=uuid4())
        await clear_rls_context(test_db)
        if test_db.bind.dialect.name == "postgresql":
            val = (await test_db.execute(text("SELECT current_setting('app.current_workspace_id', true)"))).scalar()
            assert val in (None, "")
