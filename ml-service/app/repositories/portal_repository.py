import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.repositories.database import Database
from app.repositories.models import (
    AnomalyAction,
    AuditLog,
    RevokedToken,
    Role,
    User,
)

ROLE_DESCRIPTIONS = {
    "admin": "Full portal access and user management.",
    "engineer": "Monitoring, anomaly actions, and reports.",
    "viewer": "Read-only monitoring access.",
}
ANOMALY_ACTION_TYPES = {"acknowledged", "comment", "false_positive"}


class DuplicateUserError(Exception):
    pass


class UserNotFoundError(Exception):
    pass


class PortalRepository:
    """SQLAlchemy persistence for auth, user actions, and audit records."""

    def __init__(self, database: Database) -> None:
        self.database = database

    @staticmethod
    def _ensure_roles(session: Session) -> dict[str, Role]:
        roles = {role.name: role for role in session.scalars(select(Role)).all()}
        for name, description in ROLE_DESCRIPTIONS.items():
            if name not in roles:
                role = Role(name=name, description=description)
                session.add(role)
                roles[name] = role
        session.flush()
        return roles

    @staticmethod
    def _user_payload(user: User, include_password_hash: bool = False) -> dict:
        payload = {
            "id": str(user.id),
            "email": user.email,
            "role": user.role.name,
            "is_active": user.is_active,
            "created_at": user.created_at.isoformat(),
            "updated_at": user.updated_at.isoformat(),
        }
        if include_password_hash:
            payload["password_hash"] = user.password_hash
        return payload

    def create_user(self, email: str, password_hash: str, role_name: str) -> dict:
        try:
            with self.database.session() as session:
                roles = self._ensure_roles(session)
                if role_name not in roles:
                    raise ValueError(f"Unknown role: {role_name}")
                user = User(
                    email=email.strip().casefold(),
                    password_hash=password_hash,
                    role=roles[role_name],
                )
                session.add(user)
                session.flush()
                session.refresh(user)
                return self._user_payload(user)
        except IntegrityError as error:
            raise DuplicateUserError(
                "A user with this email already exists."
            ) from error

    def get_user_by_email(self, email: str) -> dict | None:
        with self.database.session() as session:
            user = session.scalar(
                select(User).where(User.email == email.strip().casefold())
            )
            return (
                self._user_payload(user, include_password_hash=True) if user else None
            )

    def get_user_by_id(self, user_id: str) -> dict | None:
        with self.database.session() as session:
            try:
                user_uuid = uuid.UUID(user_id)
            except ValueError:
                return None
            user = session.get(User, user_uuid)
            return self._user_payload(user) if user else None

    def list_users(self) -> list[dict]:
        with self.database.session() as session:
            users = session.scalars(select(User).order_by(User.email)).all()
            return [self._user_payload(user) for user in users]

    def update_user(self, user_id: str, changes: dict[str, Any]) -> dict:
        with self.database.session() as session:
            user = self._get_user(session, user_id)
            if "role" in changes:
                roles = self._ensure_roles(session)
                if changes["role"] not in roles:
                    raise ValueError("role must be admin, engineer, or viewer.")
                user.role = roles[changes["role"]]
            if "is_active" in changes:
                user.is_active = bool(changes["is_active"])
            session.flush()
            session.refresh(user)
            return self._user_payload(user)

    def verify_session(self, user_id: str, jti: str) -> dict | None:
        with self.database.session() as session:
            try:
                user_uuid = uuid.UUID(user_id)
            except ValueError:
                return None
            user = session.get(User, user_uuid)
            revoked = session.get(RevokedToken, jti) is not None
            if user is None or not user.is_active or revoked:
                return None
            return self._user_payload(user)

    def revoke_token(self, user_id: str, jti: str, expires_at: datetime) -> None:
        with self.database.session() as session:
            self._get_user(session, user_id)
            if session.get(RevokedToken, jti) is None:
                session.add(
                    RevokedToken(
                        jti=jti,
                        user_id=uuid.UUID(user_id),
                        expires_at=expires_at,
                    )
                )

    def create_anomaly_action(
        self,
        user_id: str,
        timestamp: str,
        action_type: str,
        comment: str | None,
    ) -> dict:
        if action_type not in ANOMALY_ACTION_TYPES:
            raise ValueError("Invalid anomaly action type.")
        try:
            anomaly_time = datetime.fromisoformat(timestamp)
        except ValueError as error:
            raise ValueError("timestamp must be an ISO-8601 datetime.") from error
        with self.database.session() as session:
            user = self._get_user(session, user_id)
            action = AnomalyAction(
                anomaly_timestamp=anomaly_time,
                user_id=user.id,
                action_type=action_type,
                comment=comment,
            )
            session.add(action)
            session.flush()
            session.add(
                AuditLog(
                    user_id=user.id,
                    event_type="anomaly.action",
                    resource_type="anomaly",
                    resource_id=anomaly_time.isoformat(),
                    details={"action_type": action_type},
                )
            )
            return {
                "id": str(action.id),
                "anomaly_timestamp": action.anomaly_timestamp.isoformat(),
                "user_id": str(action.user_id),
                "user_email": user.email,
                "action_type": action.action_type,
                "comment": action.comment,
                "created_at": action.created_at.isoformat(),
            }

    def list_anomaly_actions(self, timestamp: str | None = None) -> list[dict]:
        with self.database.session() as session:
            statement = (
                select(AnomalyAction, User.email)
                .join(User)
                .order_by(AnomalyAction.created_at.desc())
            )
            if timestamp:
                try:
                    parsed = datetime.fromisoformat(timestamp)
                except ValueError as error:
                    raise ValueError(
                        "timestamp must be an ISO-8601 datetime."
                    ) from error
                statement = statement.where(AnomalyAction.anomaly_timestamp == parsed)
            return [
                {
                    "id": str(action.id),
                    "anomaly_timestamp": action.anomaly_timestamp.isoformat(),
                    "user_id": str(action.user_id),
                    "user_email": email,
                    "action_type": action.action_type,
                    "comment": action.comment,
                    "created_at": action.created_at.isoformat(),
                }
                for action, email in session.execute(statement).all()
            ]

    def create_audit_log(
        self,
        event_type: str,
        user_id: str | None = None,
        resource_type: str | None = None,
        resource_id: str | None = None,
        details: dict[str, Any] | None = None,
    ) -> dict:
        with self.database.session() as session:
            log = AuditLog(
                user_id=uuid.UUID(user_id) if user_id else None,
                event_type=event_type,
                resource_type=resource_type,
                resource_id=resource_id,
                details=details or {},
            )
            session.add(log)
            session.flush()
            return {
                "id": str(log.id),
                "event_type": log.event_type,
                "created_at": log.created_at.isoformat(),
            }

    def list_audit_logs(self, limit: int = 100) -> list[dict]:
        with self.database.session() as session:
            logs = session.scalars(
                select(AuditLog).order_by(AuditLog.created_at.desc()).limit(limit)
            ).all()
            return [
                {
                    "id": str(log.id),
                    "user_id": str(log.user_id) if log.user_id else None,
                    "event_type": log.event_type,
                    "resource_type": log.resource_type,
                    "resource_id": log.resource_id,
                    "details": log.details,
                    "created_at": log.created_at.isoformat(),
                }
                for log in logs
            ]

    @staticmethod
    def _get_user(session: Session, user_id: str) -> User:
        try:
            user_uuid = uuid.UUID(user_id)
        except ValueError as error:
            raise UserNotFoundError("User not found.") from error
        user = session.get(User, user_uuid)
        if user is None:
            raise UserNotFoundError("User not found.")
        return user
