import pandas as pd

from app.repositories.file_repository import FileRepository
from app.services.anomaly_service import AnomalyService
from app.services.data_service import DataService, HistoricalData
from app.services.model_service import ModelService
from app.services.quality_service import QualityService
from app.services.statistics_service import StatisticsService


class PortalService:
    """Composes validated historical data and domain services for the API."""

    def __init__(self, history: HistoricalData) -> None:
        self.history = history
        self.statistics_service = StatisticsService()
        self.quality_service = QualityService()
        self.anomaly_service = AnomalyService(history)
        self.model_service = ModelService()

    @classmethod
    def load(cls, repository: FileRepository | None = None) -> "PortalService":
        source = repository or FileRepository.from_environment()
        bundle = source.load()
        history = DataService().load(bundle)
        return cls(history)

    def overview(self) -> dict:
        scores = self.history.scores
        sensor_columns = [
            column for column in self.history.data.columns if column != "Timestamp"
        ]
        daily = (
            self.history.data.assign(date=self.history.data["Timestamp"].dt.floor("D"))
            .groupby("date")
            .size()
        )
        quality = self.quality_service.summary(self.history)
        anomaly_summary = self.anomaly_service.summary()
        return {
            "data_mode": "historical_replay",
            "record_count": len(self.history.data),
            "sensor_tag_count": len(sensor_columns),
            "total_valid_readings": int(
                self.history.data[sensor_columns].notna().sum().sum()
            ),
            "earliest_timestamp": self.history.data["Timestamp"].min().isoformat(),
            "latest_timestamp": self.history.data["Timestamp"].max().isoformat(),
            "data_coverage": quality["timestamp_coverage"],
            "sensors_with_source_missing_data": quality[
                "tags_with_source_missing_values"
            ],
            "constant_sensor_candidates": quality["constant_sensor_candidates"],
            "current_missing_value_count": quality["current_missing_value_count"],
            "duplicate_record_count": quality["duplicate_record_count"],
            "anomaly_candidate_count": anomaly_summary["candidate_count"],
            "model_status": "compatible",
            "training_candidate_rate": anomaly_summary["periods"]["train"][
                "candidate_rate"
            ],
            "holdout_candidate_rate": anomaly_summary["periods"]["holdout"][
                "candidate_rate"
            ],
            "daily_record_counts": [
                {"date": date.isoformat(), "records": int(count)}
                for date, count in daily.items()
            ],
            "daily_anomaly_counts": self._daily_anomaly_counts(scores),
            "limitations": [
                "Historical replay only; no live historian connection is configured.",
                "Statistical candidates are not confirmed plant alarms.",
            ],
        }

    @staticmethod
    def _daily_anomaly_counts(scores: pd.DataFrame) -> list[dict]:
        candidates = scores.loc[scores["anomaly_candidate"].astype(bool)].copy()
        if candidates.empty:
            return []
        counts = (
            candidates.assign(date=candidates["Timestamp"].dt.floor("D"))
            .groupby("date")
            .size()
        )
        return [
            {"date": date.isoformat(), "candidate_count": int(count)}
            for date, count in counts.items()
        ]

    def health(self) -> dict:
        return {
            "service_status": "ok",
            "data_mode": "historical_replay",
            "dataset_loading_status": "loaded",
            "model_loading_status": "loaded_and_compatible",
            "latest_available_timestamp": self.history.data["Timestamp"]
            .max()
            .isoformat(),
            "model_status": "compatible",
            "records": len(self.history.data),
            "sensor_tags": len(self.history.data.columns) - 1,
        }
