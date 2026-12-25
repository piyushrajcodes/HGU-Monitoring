from unittest.mock import Mock

from app import create_app
from app.repositories.file_repository import FileRepository


def test_missing_dataset_returns_degraded_health_and_503(tmp_path):
    client = create_app(repository=FileRepository(tmp_path)).test_client()

    health = client.get("/ml/health")
    assert health.status_code == 503
    assert health.json["dataset_loading_status"] == "failed"
    assert health.json["latest_available_timestamp"] is None

    overview = client.get("/ml/overview")
    assert overview.status_code == 503
    assert overview.json["error"]["code"] == "artifact_unavailable"
    assert overview.json["error"]["resource"] == "dataset"


def test_missing_model_returns_clear_health_status(tmp_path):
    for relative_path in (
        "processed/cleaned_refinery_data.csv",
        "processed/anomaly_scores.csv",
        "processed/tag_quality_audit.csv",
    ):
        path = tmp_path / relative_path
        path.parent.mkdir(parents=True, exist_ok=True)
        path.touch()

    client = create_app(repository=FileRepository(tmp_path)).test_client()
    health = client.get("/ml/health")
    assert health.status_code == 503
    assert health.json["dataset_loading_status"] == "not_loaded"
    assert health.json["model_loading_status"] == "failed"

    status = client.get("/ml/model/status")
    assert status.status_code == 503
    assert status.json["error"]["resource"] == "model"


def test_unexpected_controller_error_returns_json_500(portal, monkeypatch):
    monkeypatch.setattr(
        portal, "overview", Mock(side_effect=RuntimeError("test failure"))
    )
    response = create_app(portal).test_client().get("/ml/overview")

    assert response.status_code == 500
    assert response.json["error"]["code"] == "internal_error"
    assert response.json["error"]["message"]
