import pandas as pd

from app.services.data_service import HistoricalData


class QualityService:
    """Reports observed quality metrics and the supplied audit's source history."""

    def summary(self, history: HistoricalData) -> dict:
        sensor_columns = [column for column in history.data if column != "Timestamp"]
        current_missing = history.data[sensor_columns].isna().sum()
        source_missing = history.audit.set_index("tag_id")["missing_original"]
        deltas = history.data["Timestamp"].diff().dropna()
        cadence = deltas.mode()
        expected_interval_seconds = (
            float(cadence.iloc[0].total_seconds()) if not cadence.empty else None
        )
        expected_count = (
            int(
                (
                    history.data["Timestamp"].iloc[-1]
                    - history.data["Timestamp"].iloc[0]
                ).total_seconds()
                / expected_interval_seconds
            )
            + 1
            if expected_interval_seconds
            else len(history.data)
        )
        audit_records = [
            {key: self._json_value(value) for key, value in record.items()}
            for record in history.audit.to_dict(orient="records")
        ]
        constant_sensors = (
            history.audit.loc[history.audit["is_constant"].astype(bool), "tag_id"]
            .astype(str)
            .tolist()
        )
        return {
            "data_mode": "historical_replay",
            "record_count": len(history.data),
            "sensor_count": len(sensor_columns),
            "timestamp_invalid_count": int(history.data["Timestamp"].isna().sum()),
            "timestamp_duplicate_count": int(
                history.data["Timestamp"].duplicated().sum()
            ),
            "duplicate_record_count": int(history.data.duplicated().sum()),
            "timestamps_chronological": bool(
                history.data["Timestamp"].is_monotonic_increasing
            ),
            "observed_sampling_interval_seconds": expected_interval_seconds,
            "timestamp_coverage": (
                min(len(history.data) / expected_count, 1.0) if expected_count else 0.0
            ),
            "current_missing_value_count": int(current_missing.sum()),
            "tags_with_current_missing_values": int((current_missing > 0).sum()),
            "source_missing_value_count_from_audit": int(
                history.audit["missing_original"].sum()
            ),
            "tags_with_source_missing_values": int(
                (history.audit["missing_original"] > 0).sum()
            ),
            "imputed_value_count_from_audit": int(
                history.audit["imputed_count"].sum()
                if "imputed_count" in history.audit.columns
                else 0
            ),
            "constant_sensor_candidates": int(
                history.audit["is_constant"].astype(bool).sum()
            ),
            "constant_sensors": constant_sensors,
            "duplicate_signal_mappings": int(
                history.audit["duplicate_signal_of"].notna().sum()
                if "duplicate_signal_of" in history.audit.columns
                else 0
            ),
            "per_tag": [
                {
                    "tag_id": tag_id,
                    "current_missing_count": int(current_missing[tag_id]),
                    "source_missing_count": int(source_missing.get(tag_id, 0)),
                    "constant_candidate": bool(
                        history.audit.loc[
                            history.audit["tag_id"] == tag_id, "is_constant"
                        ]
                        .astype(bool)
                        .any()
                    ),
                }
                for tag_id in sensor_columns
            ],
            "missing_value_summary": {
                "current_missing_values": int(current_missing.sum()),
                "tags_with_current_missing_values": int((current_missing > 0).sum()),
                "source_missing_values_from_audit": int(
                    history.audit["missing_original"].sum()
                ),
                "tags_with_source_missing_values": int(
                    (history.audit["missing_original"] > 0).sum()
                ),
                "imputed_values_from_audit": int(
                    history.audit["imputed_count"].sum()
                    if "imputed_count" in history.audit.columns
                    else 0
                ),
            },
            "data_quality_audit": audit_records,
            "limitations": [
                "Cleaned readings already contain the supplied preprocessing; no additional imputation was applied.",
                "The audit contains aggregate source missing/imputation counts, not row-level cleaning provenance.",
                "No verified engineering limits, units, or equipment mappings were supplied.",
            ],
        }

    @staticmethod
    def _json_value(value):
        if pd.isna(value):
            return None
        if hasattr(value, "item"):
            return value.item()
        return value
