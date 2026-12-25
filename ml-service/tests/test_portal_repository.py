from datetime import datetime, timezone

import pytest

from app.repositories.database import Database
from app.repositories.portal_repository import (
    DuplicateUserError,
    PortalRepository,
)


@pytest.fixture
def repository():
    database = Database("sqlite:///:memory:")
    database.create_schema_for_tests()
    yield PortalRepository(database)
    database.dispose()


def test_user_roles_password_hash_storage_and_duplicate_detection(repository):
    user = repository.create_user(
        "Engineer@Example.com", "$2b$12$stored-hash", "engineer"
    )

    assert user["email"] == "engineer@example.com"
    assert user["role"] == "engineer"
    assert repository.get_user_by_email("ENGINEER@example.com")["password_hash"] == (
        "$2b$12$stored-hash"
    )
    with pytest.raises(DuplicateUserError):
        repository.create_user("engineer@example.com", "$2b$12$another-hash", "viewer")


def test_user_updates_and_revoked_token_invalidate_session(repository):
    user = repository.create_user("admin@example.com", "$2b$12$stored-hash", "admin")
    assert repository.verify_session(user["id"], "token-1")["role"] == "admin"

    updated = repository.update_user(user["id"], {"role": "engineer"})
    assert updated["role"] == "engineer"
    repository.revoke_token(
        user["id"], "token-1", expires_at=datetime.now(timezone.utc)
    )
    assert repository.verify_session(user["id"], "token-1") is None


def test_anomaly_action_and_audit_are_persisted_together(repository):
    user = repository.create_user(
        "engineer@example.com", "$2b$12$stored-hash", "engineer"
    )
    timestamp = "2026-10-01T00:00:00"

    action = repository.create_anomaly_action(
        user["id"], timestamp, "false_positive", "Reviewed; not a confirmed fault."
    )

    assert action["action_type"] == "false_positive"
    assert repository.list_anomaly_actions(timestamp)[0]["user_email"] == user["email"]
    logs = repository.list_audit_logs()
    assert len(logs) == 1
    assert logs[0]["event_type"] == "anomaly.action"
    assert logs[0]["details"] == {"action_type": "false_positive"}


def test_internal_api_requires_key_and_persists_user_and_audit(monkeypatch, portal):
    from app import create_app

    monkeypatch.setenv(
        "HGU_INTERNAL_API_KEY", "internal-test-key-that-is-at-least-32-bytes"
    )
    database = Database("sqlite:///:memory:")
    database.create_schema_for_tests()
    app = create_app(portal_service=portal, database=database)
    client = app.test_client()

    denied = client.get("/internal/users")
    assert denied.status_code == 403

    headers = {"X-Internal-Api-Key": "internal-test-key-that-is-at-least-32-bytes"}
    created = client.post(
        "/internal/users",
        headers=headers,
        json={
            "email": "admin@example.com",
            "password_hash": "$2b$12$stored-hash",
            "role": "admin",
        },
    )
    assert created.status_code == 201
    assert created.json["role"] == "admin"

    audit = client.post(
        "/internal/audit",
        headers=headers,
        json={
            "event_type": "test.user.created",
            "user_id": created.json["id"],
            "details": {"role": "admin"},
        },
    )
    assert audit.status_code == 201
    assert (
        client.get("/internal/audit", headers=headers).json["items"][0]["event_type"]
        == "test.user.created"
    )
    database.dispose()
