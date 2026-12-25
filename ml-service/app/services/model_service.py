import numpy as np

from app.services.anomaly_service import AnomalyService
from app.services.data_service import HistoricalData


class ModelService:
    """Presents metadata available from the supplied model artifact."""

    def status(self, history: HistoricalData, anomalies: AnomalyService) -> dict:
        model = history.model
        pca = model["pca"]
        variance = getattr(pca, "explained_variance_ratio_", np.array([]))
        return {
            "status": "compatible",
            "model_type": model.get("model_type", type(pca).__name__),
            "model_version": "not recorded in artifact",
            "training_window": {
                "training_rows": int(model.get("training_rows", 0)),
                "training_end": model.get("training_end"),
                "holdout_rows": int(model.get("holdout_rows", 0)),
                "holdout_start": model.get("holdout_start"),
            },
            "feature_count": len(model["feature_names"]),
            "feature_names": model["feature_names"],
            "dataset_sensor_count": len(
                [column for column in history.data.columns if column != "Timestamp"]
            ),
            "pca_component_count": int(pca.n_components_),
            "explained_variance_ratio_sum": float(np.sum(variance)),
            "thresholds": {
                "hotelling_t2_train_p99": float(model["t2_limit_train_p99"]),
                "spe_train_p99": float(model["spe_limit_train_p99"]),
            },
            "candidate_rates": anomalies.summary()["periods"],
            "artifact_load_warnings": list(history.model_load_warnings),
            "warning": model.get("warning"),
            "drift_interpretation": (
                "The elevated holdout candidate rate may indicate drift or a changed "
                "operating regime and requires investigation; it is not proof of failure."
            ),
            "prediction_status": "Prediction model not configured.",
        }
