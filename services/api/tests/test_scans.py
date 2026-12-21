"""Scan lifecycle API tests."""

import pytest
from httpx import AsyncClient
from uuid import uuid4


async def _create_project_and_target(client: AsyncClient, auth_headers: dict) -> tuple[str, str]:
    proj = await client.post(
        "/api/v1/projects",
        json={"name": "Acme Site", "description": "Primary web app"},
        headers=auth_headers,
    )
    assert proj.status_code == 201
    project_id = proj.json()["id"]

    tgt = await client.post(
        f"/api/v1/projects/{project_id}/targets",
        json={"url": "https://example.com", "environment": "production"},
        headers=auth_headers,
    )
    assert tgt.status_code == 201
    return project_id, tgt.json()["id"]


class TestScanCreate:
    @pytest.mark.asyncio
    async def test_create_scan_success(self, client: AsyncClient, auth_headers):
        project_id, target_id = await _create_project_and_target(client, auth_headers)
        response = await client.post(
            f"/api/v1/targets/{target_id}/scans",
            json={"project_id": project_id, "target_id": target_id, "mode": "public", "confirmation": {"authorized": True}},
            headers={**auth_headers, "Idempotency-Key": "scan-key-1"},
        )
        assert response.status_code == 202
        data = response.json()
        assert data["state"] == "queued"
        assert data["mode"] == "public"

        # Idempotent retry returns same scan ID
        retry = await client.post(
            f"/api/v1/targets/{target_id}/scans",
            json={"project_id": project_id, "target_id": target_id, "mode": "public", "confirmation": {"authorized": True}},
            headers={**auth_headers, "Idempotency-Key": "scan-key-1"},
        )
        assert retry.status_code == 202
        assert retry.json()["id"] == data["id"]

    @pytest.mark.asyncio
    async def test_create_scan_deep_requires_verification(self, client: AsyncClient, auth_headers):
        project_id, target_id = await _create_project_and_target(client, auth_headers)
        response = await client.post(
            f"/api/v1/targets/{target_id}/scans",
            json={"project_id": project_id, "target_id": target_id, "mode": "deep", "confirmation": {"authorized": True}},
            headers=auth_headers,
        )
        assert response.status_code == 403

    @pytest.mark.asyncio
    async def test_create_scan_invalid_mode(self, client: AsyncClient, auth_headers):
        response = await client.post(
            "/api/v1/scans",
            json={"project_id": str(uuid4()), "target_id": str(uuid4()), "mode": "invalid"},
            headers=auth_headers,
        )
        assert response.status_code == 422

    @pytest.mark.asyncio
    async def test_create_scan_unauthenticated(self, client: AsyncClient):
        response = await client.post(
            "/api/v1/scans",
            json={"project_id": str(uuid4()), "target_id": str(uuid4()), "mode": "public"},
        )
        assert response.status_code == 401


class TestScanListAndStatus:
    @pytest.mark.asyncio
    async def test_list_scans(self, client: AsyncClient, auth_headers):
        response = await client.get("/api/v1/scans", headers=auth_headers)
        assert response.status_code == 200
        assert "items" in response.json()

    @pytest.mark.asyncio
    async def test_list_scans_unauthenticated(self, client: AsyncClient):
        response = await client.get("/api/v1/scans")
        assert response.status_code == 401

    @pytest.mark.asyncio
    async def test_get_scan_not_found(self, client: AsyncClient, auth_headers):
        response = await client.get(f"/api/v1/scans/{uuid4()}", headers=auth_headers)
        assert response.status_code == 404
