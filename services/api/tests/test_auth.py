"""Authentication and RBAC tests."""

import pytest
from httpx import AsyncClient


class TestAuthRegister:
    """Tests for user registration."""

    async def test_register_success(self, client: AsyncClient):
        response = await client.post("/api/v1/auth/register", json={
            "email": "test@example.com",
            "password": "SecurePass123!",
            "workspace_name": "Test Workspace",
            "workspace_slug": "test-workspace"
        })
        assert response.status_code == 201
        data = response.json()
        assert "access_token" in data
        assert "refresh_token" in data

    async def test_register_duplicate_email(self, client: AsyncClient):
        await client.post("/api/v1/auth/register", json={
            "email": "test@example.com",
            "password": "SecurePass123!",
            "workspace_name": "Test Workspace",
            "workspace_slug": "test-workspace"
        })
        response = await client.post("/api/v1/auth/register", json={
            "email": "test@example.com",
            "password": "SecurePass123!",
            "workspace_name": "Test Workspace 2",
            "workspace_slug": "test-workspace-2"
        })
        assert response.status_code == 400

    async def test_register_duplicate_slug(self, client: AsyncClient):
        await client.post("/api/v1/auth/register", json={
            "email": "test@example.com",
            "password": "SecurePass123!",
            "workspace_name": "Test Workspace",
            "workspace_slug": "test-workspace"
        })
        response = await client.post("/api/v1/auth/register", json={
            "email": "test2@example.com",
            "password": "SecurePass123!",
            "workspace_name": "Test Workspace 2",
            "workspace_slug": "test-workspace"
        })
        assert response.status_code == 400

    async def test_register_weak_password(self, client: AsyncClient):
        response = await client.post("/api/v1/auth/register", json={
            "email": "test@example.com",
            "password": "weak",
            "workspace_name": "Test Workspace",
            "workspace_slug": "test-workspace"
        })
        assert response.status_code in (400, 422)


class TestAuthLogin:
    """Tests for user login."""

    async def test_login_success(self, client: AsyncClient):
        await client.post("/api/v1/auth/register", json={
            "email": "test@example.com",
            "password": "SecurePass123!",
            "workspace_name": "Test Workspace",
            "workspace_slug": "test-workspace"
        })
        response = await client.post("/api/v1/auth/login", data={
            "username": "test@example.com",
            "password": "SecurePass123!"
        })
        assert response.status_code == 200
        data = response.json()
        assert "access_token" in data

    async def test_login_wrong_password(self, client: AsyncClient):
        await client.post("/api/v1/auth/register", json={
            "email": "test@example.com",
            "password": "SecurePass123!",
            "workspace_name": "Test Workspace",
            "workspace_slug": "test-workspace"
        })
        response = await client.post("/api/v1/auth/login", data={
            "username": "test@example.com",
            "password": "WrongPass123!"
        })
        assert response.status_code == 401

    async def test_login_nonexistent_user(self, client: AsyncClient):
        response = await client.post("/api/v1/auth/login", data={
            "username": "nonexistent@example.com",
            "password": "password"
        })
        assert response.status_code == 401


class TestAuthMe:
    """Tests for /auth/me endpoint."""

    async def test_get_me_success(self, client: AsyncClient):
        await client.post("/api/v1/auth/register", json={
            "email": "test@example.com",
            "password": "SecurePass123!",
            "workspace_name": "Test Workspace",
            "workspace_slug": "test-workspace"
        })
        login = await client.post("/api/v1/auth/login", data={
            "username": "test@example.com",
            "password": "SecurePass123!"
        })
        token = login.json()["access_token"]
        response = await client.get("/api/v1/auth/me", headers={
            "Authorization": f"Bearer {token}"
        })
        assert response.status_code == 200
        data = response.json()
        assert data["email"] == "test@example.com"
        assert data["role"] == "owner"

    async def test_get_me_unauthenticated(self, client: AsyncClient):
        response = await client.get("/api/v1/auth/me")
        assert response.status_code == 401