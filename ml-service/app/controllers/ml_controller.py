import math

from flask import current_app, jsonify, request

from app.domain.errors import ArtifactUnavailableError, RequestValidationError


class MlController:
    """Translate HTTP parameters and service results into REST responses."""

    @staticmethod
    def _portal():
        failure = current_app.extensions.get("hgu_load_failure")
        if failure is not None:
            raise ArtifactUnavailableError(
                failure["resource"],
                "Required historical service artifacts are unavailable.",
            )
        return current_app.extensions["hgu_portal"]

    @staticmethod
    def _integer(name: str, default: int) -> int:
        value = request.args.get(name)
        if value is None:
            return default
        try:
            return int(value)
        except ValueError as error:
            raise RequestValidationError(f"{name} must be an integer.") from error

    @staticmethod
    def _float(name: str) -> float | None:
        value = request.args.get(name)
        if value is None:
            return None
        try:
            parsed = float(value)
        except ValueError as error:
            raise RequestValidationError(f"{name} must be numeric.") from error
        if not math.isfinite(parsed):
            raise RequestValidationError(f"{name} must be a finite number.")
        return parsed

    def health(self):
        failure = current_app.extensions.get("hgu_load_failure")
        if failure is not None:
            resource = failure["resource"]
            return (
                jsonify(
                    {
                        "service_status": "degraded",
                        "data_mode": "historical_replay",
                        "dataset_loading_status": (
                            "failed" if resource == "dataset" else "not_loaded"
                        ),
                        "model_loading_status": (
                            "failed" if resource == "model" else "not_loaded"
                        ),
                        "latest_available_timestamp": None,
                    }
                ),
                503,
            )
        return jsonify(self._portal().health())

    def overview(self):
        return jsonify(self._portal().overview())

    def tags(self):
        return jsonify(
            self._portal().statistics_service.list_tags(
                self._portal().history,
                search=request.args.get("search", "").strip(),
                limit=self._integer("limit", 300),
                offset=self._integer("offset", 0),
            )
        )

    def tag_statistics(self, tag_id: str):
        portal = self._portal()
        return jsonify(portal.statistics_service.statistics(portal.history, tag_id))

    def tag_history(self, tag_id: str):
        portal = self._portal()
        return jsonify(
            portal.statistics_service.history(
                portal.history,
                tag_id,
                start=request.args.get("start"),
                end=request.args.get("end"),
                limit=self._integer("limit", 5000),
                offset=self._integer("offset", 0),
            )
        )

    def anomalies(self):
        portal = self._portal()
        return jsonify(
            portal.anomaly_service.candidates(
                start=request.args.get("start"),
                end=request.args.get("end"),
                tag_id=request.args.get("tag_id"),
                period=request.args.get("period"),
                min_t2=self._float("min_t2"),
                min_spe=self._float("min_spe"),
                sort_by=request.args.get("sort_by", "timestamp"),
                sort_order=request.args.get("sort_order", "asc").lower(),
                limit=self._integer("limit", 500),
                offset=self._integer("offset", 0),
            )
        )

    def model_status(self):
        portal = self._portal()
        return jsonify(
            portal.model_service.status(portal.history, portal.anomaly_service)
        )

    def data_quality(self):
        portal = self._portal()
        return jsonify(portal.quality_service.summary(portal.history))

    @staticmethod
    def train():
        return (
            jsonify(
                {
                    "error": {
                        "code": "training_forbidden",
                        "message": (
                            "Training is disabled in this service. An authorized "
                            "administrative workflow is not configured."
                        ),
                    }
                }
            ),
            403,
        )

    @staticmethod
    def predict():
        return (
            jsonify(
                {
                    "error": {
                        "code": "prediction_not_configured",
                        "message": "Prediction model not configured.",
                    }
                }
            ),
            501,
        )
