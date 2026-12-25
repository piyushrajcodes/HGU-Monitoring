import hmac
import re
from datetime import datetime, timezone

from flask import Blueprint, current_app, jsonify, request

from app.domain.errors import MissingArtifactError
from app.repositories.portal_repository import (
    DuplicateUserError,
    PortalRepository,
    UserNotFoundError,
)

internal = Blueprint("internal", __name__)
EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


@internal.before_request
def require_internal_key():
    configured_key = current_app.config.get("HGU_INTERNAL_API_KEY")
    supplied_key = request.headers.get("X-Internal-Api-Key", "")
    if not configured_key:
        return (
            jsonify(
                {
                    "error": {
                        "code": "internal_api_not_configured",
                        "message": "Internal service authentication is not configured.",
                    }
                }
            ),
            503,
        )
    if not hmac.compare_digest(configured_key, supplied_key):
        return (
            jsonify(
                {
                    "error": {
                        "code": "internal_api_forbidden",
                        "message": "Valid internal service authentication is required.",
                    }
                }
            ),
            403,
        )
    database = current_app.extensions.get("hgu_database")
    if database is None:
        return (
            jsonify(
                {
                    "error": {
                        "code": "database_not_configured",
                        "message": "Database persistence is not configured.",
                    }
                }
            ),
            503,
        )
    return None


def repository() -> PortalRepository:
    return PortalRepository(current_app.extensions["hgu_database"])


def body_object() -> dict:
    body = request.get_json(silent=True)
    if not isinstance(body, dict):
        raise ValueError("Request body must be a JSON object.")
    return body


@internal.post("/users")
def create_user():
    body = body_object()
    email = body.get("email")
    password_hash = body.get("password_hash")
    role = body.get("role", "viewer")
    if not isinstance(email, str) or not EMAIL_PATTERN.fullmatch(email.strip()):
        raise ValueError("A valid email is required.")
    if not isinstance(password_hash, str) or not password_hash.startswith("$2"):
        raise ValueError("A bcrypt password_hash is required.")
    if role not in {"admin", "engineer", "viewer"}:
        raise ValueError("role must be admin, engineer, or viewer.")
    try:
        user = repository().create_user(email, password_hash, role)
    except DuplicateUserError as error:
        return (
            jsonify({"error": {"code": "user_exists", "message": str(error)}}),
            409,
        )
    return jsonify(user), 201


@internal.get("/users/by-email")
def get_user_by_email():
    email = request.args.get("email", "")
    if not email:
        raise ValueError("email query parameter is required.")
    user = repository().get_user_by_email(email)
    if user is None:
        return (
            jsonify(
                {"error": {"code": "user_not_found", "message": "User not found."}}
            ),
            404,
        )
    return jsonify(user)


@internal.get("/users")
def list_users():
    return jsonify({"users": repository().list_users()})


@internal.get("/users/<user_id>")
def get_user(user_id: str):
    user = repository().get_user_by_id(user_id)
    if user is None:
        return (
            jsonify(
                {"error": {"code": "user_not_found", "message": "User not found."}}
            ),
            404,
        )
    return jsonify(user)


@internal.patch("/users/<user_id>")
def update_user(user_id: str):
    body = body_object()
    if not body or set(body) - {"role", "is_active"}:
        raise ValueError("Only role and is_active may be updated.")
    if "role" in body and body["role"] not in {"admin", "engineer", "viewer"}:
        raise ValueError("role must be admin, engineer, or viewer.")
    if "is_active" in body and not isinstance(body["is_active"], bool):
        raise ValueError("is_active must be a boolean.")
    try:
        return jsonify(repository().update_user(user_id, body))
    except UserNotFoundError as error:
        return (
            jsonify({"error": {"code": "user_not_found", "message": str(error)}}),
            404,
        )


@internal.post("/sessions/verify")
def verify_session():
    body = body_object()
    user_id, jti = body.get("user_id"), body.get("jti")
    if not isinstance(user_id, str) or not isinstance(jti, str):
        raise ValueError("user_id and jti are required.")
    user = repository().verify_session(user_id, jti)
    return jsonify({"valid": user is not None, "user": user})


@internal.post("/sessions/revoke")
def revoke_session():
    body = body_object()
    user_id, jti, expiry = body.get("user_id"), body.get("jti"), body.get("expires_at")
    if not isinstance(user_id, str) or not isinstance(jti, str):
        raise ValueError("user_id and jti are required.")
    if not isinstance(expiry, (int, float)):
        raise ValueError("expires_at must be a Unix timestamp.")
    expires_at = datetime.fromtimestamp(expiry, tz=timezone.utc)
    try:
        repository().revoke_token(user_id, jti, expires_at)
    except UserNotFoundError as error:
        return (
            jsonify({"error": {"code": "user_not_found", "message": str(error)}}),
            404,
        )
    return jsonify({"revoked": True})


@internal.post("/audit")
def create_audit_log():
    body = body_object()
    event_type = body.get("event_type")
    details = body.get("details", {})
    if not isinstance(event_type, str) or not event_type.strip():
        raise ValueError("event_type is required.")
    if not isinstance(details, dict):
        raise ValueError("details must be a JSON object.")
    try:
        return (
            jsonify(
                repository().create_audit_log(
                    event_type=event_type,
                    user_id=body.get("user_id"),
                    resource_type=body.get("resource_type"),
                    resource_id=body.get("resource_id"),
                    details=details,
                )
            ),
            201,
        )
    except UserNotFoundError as error:
        return (
            jsonify({"error": {"code": "user_not_found", "message": str(error)}}),
            404,
        )


@internal.get("/audit")
def list_audit_logs():
    limit = request.args.get("limit", "100")
    try:
        limit_value = int(limit)
    except ValueError as error:
        raise ValueError("limit must be an integer.") from error
    if limit_value < 1 or limit_value > 1000:
        raise ValueError("limit must be between 1 and 1000.")
    return jsonify({"items": repository().list_audit_logs(limit_value)})


@internal.post("/anomaly-actions")
def create_anomaly_action():
    body = body_object()
    user_id = body.get("user_id")
    timestamp = body.get("timestamp")
    action_type = body.get("action_type")
    comment = body.get("comment")
    if not all(isinstance(value, str) for value in (user_id, timestamp, action_type)):
        raise ValueError("user_id, timestamp, and action_type are required strings.")
    if comment is not None and not isinstance(comment, str):
        raise ValueError("comment must be a string.")
    try:
        return (
            jsonify(
                repository().create_anomaly_action(
                    user_id, timestamp, action_type, comment
                )
            ),
            201,
        )
    except UserNotFoundError as error:
        return (
            jsonify({"error": {"code": "user_not_found", "message": str(error)}}),
            404,
        )


@internal.get("/anomaly-actions")
def list_anomaly_actions():
    timestamp = request.args.get("timestamp")
    return jsonify({"items": repository().list_anomaly_actions(timestamp)})


@internal.errorhandler(ValueError)
def handle_internal_value_error(error: ValueError):
    return jsonify({"error": {"code": "invalid_request", "message": str(error)}}), 400


@internal.errorhandler(MissingArtifactError)
def handle_internal_artifact_error(error: MissingArtifactError):
    return (
        jsonify({"error": {"code": "artifact_unavailable", "message": str(error)}}),
        503,
    )
