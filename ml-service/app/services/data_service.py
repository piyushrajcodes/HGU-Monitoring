from dataclasses import dataclass

import numpy as np
import pandas as pd

from app.domain.errors import DataValidationError, UnknownTagError
from app.repositories.file_repository import DataBundle


@dataclass(frozen=True)
class HistoricalData:
    data: pd.DataFrame
    scores: pd.DataFrame
    audit: pd.DataFrame
    model: dict
    model_load_warnings: tuple[str, ...]


class DataService:
    """Validates supplied files without repeating preprocessing or imputation."""

    def load(self, bundle: DataBundle) -> HistoricalData:
        data = bundle.data.copy()
        scores = bundle.scores.copy()
        audit = bundle.audit.copy()
        required_score_columns = {
            "Timestamp",
            "hotelling_t2",
            "spe_q_residual",
            "t2_limit_train_p99",
            "spe_limit_train_p99",
            "anomaly_candidate",
            "period",
            "top_3_residual_tags",
        }
        missing_score_columns = required_score_columns - set(scores.columns)
        if missing_score_columns:
            raise DataValidationError(
                f"Anomaly score artifact is missing columns: {sorted(missing_score_columns)}"
            )
        if "Timestamp" not in data:
            raise DataValidationError("Cleaned dataset is missing Timestamp.")

        try:
            data["Timestamp"] = pd.to_datetime(data["Timestamp"], errors="raise")
            scores["Timestamp"] = pd.to_datetime(scores["Timestamp"], errors="raise")
        except (ValueError, TypeError) as error:
            raise DataValidationError(
                f"Invalid timestamp in supplied artifacts: {error}"
            ) from error

        if data["Timestamp"].isna().any():
            raise DataValidationError("Cleaned dataset contains invalid timestamps.")
        if data["Timestamp"].duplicated().any():
            raise DataValidationError("Cleaned dataset contains duplicate timestamps.")
        if not data["Timestamp"].is_monotonic_increasing:
            raise DataValidationError("Cleaned dataset is not in chronological order.")
        if not scores["Timestamp"].equals(data["Timestamp"]):
            raise DataValidationError(
                "Anomaly score timestamps must exactly match dataset timestamps and order."
            )
        if data.columns.duplicated().any():
            duplicates = data.columns[data.columns.duplicated()].tolist()
            raise DataValidationError(
                f"Cleaned dataset has duplicate column names: {duplicates}"
            )

        sensor_columns = [column for column in data.columns if column != "Timestamp"]
        if not sensor_columns:
            raise DataValidationError("Cleaned dataset contains no sensor columns.")
        for column in sensor_columns:
            converted = pd.to_numeric(data[column], errors="coerce")
            invalid = data[column].notna() & converted.isna()
            if invalid.any():
                raise DataValidationError(
                    f"Sensor {column} contains {int(invalid.sum())} non-numeric values."
                )
            non_finite = converted.notna() & ~np.isfinite(converted)
            if non_finite.any():
                raise DataValidationError(
                    f"Sensor {column} contains {int(non_finite.sum())} non-finite values."
                )
            data[column] = converted

        expected_audit_columns = {"tag_id", "missing_original", "is_constant"}
        missing_audit_columns = expected_audit_columns - set(audit.columns)
        if missing_audit_columns:
            raise DataValidationError(
                f"Quality audit is missing columns: {sorted(missing_audit_columns)}"
            )
        unknown_audit_tags = sorted(set(audit["tag_id"]) - set(sensor_columns))
        if unknown_audit_tags:
            raise DataValidationError(
                f"Quality audit references tags absent from the dataset: {unknown_audit_tags}"
            )
        return HistoricalData(
            data=data,
            scores=scores,
            audit=audit,
            model=bundle.model,
            model_load_warnings=bundle.model_load_warnings,
        )

    @staticmethod
    def tags(history: HistoricalData) -> list[str]:
        return [column for column in history.data.columns if column != "Timestamp"]

    @staticmethod
    def require_tag(history: HistoricalData, tag_id: str) -> None:
        if tag_id not in DataService.tags(history):
            raise UnknownTagError(f"Unknown tag_id: {tag_id}")
