import logging
import os
import time

from flask import Flask, g, jsonify, request
from werkzeug.exceptions import HTTPException

from app.api.routes import ml
from app.api.internal_routes import internal
from app.controllers.ml_controller import MlController
from app.domain.errors import (
    ArtifactUnavailableError,
    DataValidationError,
    MissingArtifactError,
    RequestValidationError,
    UnknownTagError,
)
from app.repositories.file_repository import FileRepository
from app.repositories.database import Database
from app.services.portal_service import PortalService


def create_app(
    portal_service: PortalService | None = None,
    repository: FileRepository | None = None,
    database: Database | None = None,
) -> Flask:
    if portal_service is not None and repository is not None:
        raise ValueError("Provide either portal_service or repository, not both.")
    app = Flask(__name__)
    app.json.sort_keys = False
    app.logger.setLevel(logging.INFO)
    app.extensions["hgu_portal"] = portal_service
    app.extensions["hgu_load_failure"] = None
    if portal_service is None:
        try:
            app.extensions["hgu_portal"] = PortalService.load(repository)
        except MissingArtifactError as error:
            app.extensions["hgu_load_failure"] = {
                "resource": error.resource,
                "message": str(error),
            }
            app.logger.error("Required artifact unavailable: %s", error)
        except DataValidationError as error:
            app.extensions["hgu_load_failure"] = {
                "resource": "validation",
                "message": str(error),
            }
            app.logger.error("Historical artifact validation failed: %s", error)
    app.extensions["hgu_controller"] = MlController()
    app.extensions["hgu_database"] = (
        database if database is not None else Database.from_environment()
    )
    app.config["HGU_INTERNAL_API_KEY"] = os.environ.get("HGU_INTERNAL_API_KEY")
    app.register_blueprint(ml, url_prefix="/ml")
    app.register_blueprint(internal, url_prefix="/internal")

    @app.before_request
    def record_request_start():
        g.request_start = time.perf_counter()

    @app.after_request
    def log_api_request(response):
        elapsed_ms = (time.perf_counter() - g.request_start) * 1000
        app.logger.info(
            "api_request method=%s path=%s status=%s duration_ms=%.2f",
            request.method,
            request.path,
            response.status_code,
            elapsed_ms,
        )
        return response

    @app.errorhandler(RequestValidationError)
    def handle_request_validation(error: RequestValidationError):
        return (
            jsonify({"error": {"code": "invalid_request", "message": str(error)}}),
            400,
        )

    @app.errorhandler(UnknownTagError)
    def handle_unknown_tag(error: UnknownTagError):
        return jsonify({"error": {"code": "tag_not_found", "message": str(error)}}), 404

    @app.errorhandler(DataValidationError)
    def handle_data_error(error: DataValidationError):
        app.logger.exception("Supplied historical artifacts failed validation")
        return (
            jsonify(
                {"error": {"code": "data_validation_error", "message": str(error)}}
            ),
            503,
        )

    @app.errorhandler(ArtifactUnavailableError)
    def handle_unavailable_artifact(error: ArtifactUnavailableError):
        return (
            jsonify(
                {
                    "error": {
                        "code": "artifact_unavailable",
                        "resource": error.resource,
                        "message": str(error),
                    }
                }
            ),
            503,
        )

    @app.errorhandler(HTTPException)
    def handle_http_error(error: HTTPException):
        return (
            jsonify(
                {
                    "error": {
                        "code": error.name.lower().replace(" ", "_"),
                        "message": error.description,
                    }
                }
            ),
            error.code,
        )

    @app.errorhandler(Exception)
    def handle_unexpected_error(error: Exception):
        app.logger.exception("Unhandled ML service error")
        return (
            jsonify(
                {
                    "error": {
                        "code": "internal_error",
                        "message": "The ML service could not complete the request.",
                    }
                }
            ),
            500,
        )

    return app
