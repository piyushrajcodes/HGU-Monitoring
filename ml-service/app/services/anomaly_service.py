import logging
import re

import numpy as np

from app.domain.errors import (
    DataValidationError,
    RequestValidationError,
    UnknownTagError,
)
from app.services.data_service import HistoricalData
from app.services.date_range import parse_date_range

logger = logging.getLogger(__name__)


class AnomalyService:
    """Validates the supplied PCA artifact and serves its historical score artifact."""

    def __init__(self, history: HistoricalData) -> None:
        self.history = history
        self._validate_model_features()
        self._verify_precomputed_scores()

    def _validate_model_features(self) -> None:
        model = self.history.model
        features = model.get("feature_names") if isinstance(model, dict) else None
        if not isinstance(features, list) or not features:
            raise DataValidationError("PCA model artifact has no feature_names list.")
        sensor_columns = [
            column for column in self.history.data.columns if column != "Timestamp"
        ]
        missing = [feature for feature in features if feature not in sensor_columns]
        duplicates = sorted(
            {feature for feature in features if features.count(feature) > 1}
        )
        ordered_features = [
            column for column in sensor_columns if column in set(features)
        ]
        if missing or duplicates or features != ordered_features:
            raise DataValidationError(
                "PCA feature mismatch: "
                f"missing={missing}, duplicate={duplicates}, "
                f"saved_order_matches_dataset={features == ordered_features}."
            )

        expected_count = len(features)
        for name in ("imputer", "scaler", "pca"):
            estimator = model.get(name)
            actual_count = getattr(estimator, "n_features_in_", expected_count)
            if int(actual_count) != expected_count:
                raise DataValidationError(
                    f"Model {name} expects {actual_count} features; artifact lists {expected_count}."
                )
        component_count = getattr(model.get("pca"), "n_components_", None)
        component_shape = getattr(
            model.get("pca"), "components_", np.empty((0, 0))
        ).shape
        if component_shape[1] != expected_count:
            raise DataValidationError(
                f"PCA components expect {component_shape[1]} features; found {expected_count}."
            )
        logger.info(
            "PCA feature compatibility passed: %d of %d sensor columns; %s components",
            expected_count,
            len(sensor_columns),
            component_count,
        )

    def _verify_precomputed_scores(self) -> None:
        """Check model/data compatibility; the portal still serves the supplied scores."""
        model = self.history.model
        features = model["feature_names"]
        values = self.history.data.loc[:, features]
        imputed = model["imputer"].transform(values)
        scaled = model["scaler"].transform(imputed)
        pca = model["pca"]
        transformed = pca.transform(scaled)
        t2 = np.sum((transformed**2) / pca.explained_variance_, axis=1)
        residual = scaled - pca.inverse_transform(transformed)
        spe = np.sum(residual**2, axis=1)
        supplied_t2 = self.history.scores["hotelling_t2"].to_numpy(dtype=float)
        supplied_spe = self.history.scores["spe_q_residual"].to_numpy(dtype=float)
        if not np.allclose(t2, supplied_t2, rtol=1e-8, atol=1e-8):
            raise DataValidationError(
                "PCA model T² output does not match supplied anomaly scores."
            )
        if not np.allclose(spe, supplied_spe, rtol=1e-8, atol=1e-8):
            raise DataValidationError(
                "PCA model SPE output does not match supplied anomaly scores."
            )

        t2_threshold = float(model["t2_limit_train_p99"])
        spe_threshold = float(model["spe_limit_train_p99"])
        recomputed_flags = (supplied_t2 > t2_threshold) | (supplied_spe > spe_threshold)
        supplied_flags = (
            self.history.scores["anomaly_candidate"].astype(bool).to_numpy()
        )
        if not np.array_equal(recomputed_flags, supplied_flags):
            raise DataValidationError(
                "Supplied anomaly candidate flags do not match the model thresholds."
            )

        tags = set(self.history.data.columns) - {"Timestamp"}
        for value in self.history.scores["top_3_residual_tags"].dropna().astype(str):
            unknown = [
                tag.strip()
                for tag in value.split(",")
                if tag.strip() and tag.strip() not in tags
            ]
            if unknown:
                raise DataValidationError(
                    f"Anomaly score references unknown contributing tags: {unknown}"
                )
        logger.info(
            "Supplied T²/SPE values and candidate flags exactly match the loaded model."
        )

    def candidates(
        self,
        start: str | None = None,
        end: str | None = None,
        tag_id: str | None = None,
        period: str | None = None,
        min_t2: float | None = None,
        min_spe: float | None = None,
        sort_by: str = "timestamp",
        sort_order: str = "asc",
        limit: int = 500,
        offset: int = 0,
    ) -> dict:
        if limit < 1 or limit > 5000 or offset < 0:
            raise RequestValidationError(
                "limit must be 1..5000 and offset non-negative."
            )
        frame = self.history.scores.loc[
            self.history.scores["anomaly_candidate"].astype(bool)
        ].copy()
        start_at, end_at, end_is_exclusive = parse_date_range(start, end)
        if start_at is not None:
            frame = frame.loc[frame["Timestamp"] >= start_at]
        if end_at is not None:
            if end_is_exclusive:
                frame = frame.loc[frame["Timestamp"] < end_at]
            else:
                frame = frame.loc[frame["Timestamp"] <= end_at]
        if tag_id:
            if tag_id not in self.history.data.columns:
                raise UnknownTagError(f"Unknown tag_id: {tag_id}")
            escaped = re.escape(tag_id)
            frame = frame.loc[
                frame["top_3_residual_tags"]
                .fillna("")
                .str.contains(
                    rf"(?<![A-Za-z0-9_.]){escaped}(?![A-Za-z0-9_.])", regex=True
                )
            ]
        if period:
            if period not in {"train", "holdout"}:
                raise RequestValidationError("period must be 'train' or 'holdout'.")
            frame = frame.loc[frame["period"] == period]
        if min_t2 is not None:
            frame = frame.loc[frame["hotelling_t2"] >= min_t2]
        if min_spe is not None:
            frame = frame.loc[frame["spe_q_residual"] >= min_spe]
        sort_columns = {
            "timestamp": "Timestamp",
            "hotelling_t2": "hotelling_t2",
            "spe_q_residual": "spe_q_residual",
        }
        if sort_by not in sort_columns:
            raise RequestValidationError(
                "sort_by must be timestamp, hotelling_t2, or spe_q_residual. "
                "The supplied artifact has no aggregate anomaly_score."
            )
        if sort_order not in {"asc", "desc"}:
            raise RequestValidationError("sort_order must be 'asc' or 'desc'.")
        frame = frame.sort_values(
            sort_columns[sort_by], ascending=sort_order == "asc", kind="stable"
        )

        total = len(frame)
        rows = [
            {
                "timestamp": row.Timestamp.isoformat(),
                "hotelling_t2": float(row.hotelling_t2),
                "spe_q_residual": float(row.spe_q_residual),
                "t2_threshold": float(row.t2_limit_train_p99),
                "spe_threshold": float(row.spe_limit_train_p99),
                "period": str(row.period),
                "top_contributing_tags": [
                    item.strip()
                    for item in str(row.top_3_residual_tags).split(",")
                    if item.strip()
                ],
                "candidate_status": "unreviewed_statistical_candidate",
            }
            for row in frame.iloc[offset : offset + limit].itertuples(index=False)
        ]
        return {
            "total": total,
            "sort_by": sort_by,
            "sort_order": sort_order,
            "score_note": (
                "No single aggregate anomaly_score is present in the supplied "
                "artifact; T² and SPE/Q are returned and can be filtered or sorted."
            ),
            "items": rows,
        }

    def summary(self) -> dict:
        scores = self.history.scores
        flags = scores["anomaly_candidate"].astype(bool)
        periods = {}
        for period in ("train", "holdout"):
            subset = scores.loc[scores["period"] == period, "anomaly_candidate"].astype(
                bool
            )
            periods[period] = {
                "records": int(len(subset)),
                "candidate_count": int(subset.sum()),
                "candidate_rate": float(subset.mean()) if len(subset) else 0.0,
            }
        return {
            "candidate_count": int(flags.sum()),
            "periods": periods,
            "thresholds": {
                "hotelling_t2": float(self.history.model["t2_limit_train_p99"]),
                "spe_q_residual": float(self.history.model["spe_limit_train_p99"]),
            },
            "interpretation": "Statistical candidates only; not confirmed faults or alarms.",
        }
