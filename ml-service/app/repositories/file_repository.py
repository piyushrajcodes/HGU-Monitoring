import logging
import os
import pickle
import warnings
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import joblib
import pandas as pd

from app.domain.errors import DataValidationError, MissingArtifactError

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class DataBundle:
    data: pd.DataFrame
    scores: pd.DataFrame
    audit: pd.DataFrame
    model: dict[str, Any]
    model_load_warnings: tuple[str, ...]


class FileRepository:
    """Read-only loader for the supplied historical data and model artifacts."""

    def __init__(self, data_dir: Path) -> None:
        self.data_dir = data_dir

    @classmethod
    def from_environment(cls) -> "FileRepository":
        default_dir = Path(__file__).resolve().parents[3] / "data"
        data_dir = Path(os.environ.get("HGU_DATA_DIR", str(default_dir))).resolve()
        return cls(data_dir)

    def load(self) -> DataBundle:
        processed = self.data_dir / "processed"
        data_path = processed / "cleaned_refinery_data.csv"
        score_path = processed / "anomaly_scores.csv"
        audit_path = processed / "tag_quality_audit.csv"
        model_path = self.data_dir / "models" / "hgu_pca_anomaly_model.joblib"
        required = (
            ("dataset", data_path),
            ("anomaly_scores", score_path),
            ("quality_audit", audit_path),
            ("model", model_path),
        )
        for resource, path in required:
            if not path.is_file():
                raise MissingArtifactError(
                    resource, f"Required {resource} artifact not found: {path}"
                )

        data = self._read_csv(data_path, "cleaned dataset")
        scores = self._read_csv(score_path, "anomaly score")
        audit = self._read_csv(audit_path, "quality audit")
        load_warnings: list[str] = []
        try:
            with warnings.catch_warnings(record=True) as caught:
                warnings.simplefilter("always")
                model = joblib.load(model_path)
        except (
            OSError,
            EOFError,
            pickle.UnpicklingError,
            ValueError,
            ImportError,
            AttributeError,
            KeyError,
            TypeError,
        ) as error:
            raise DataValidationError(
                f"Unable to load supplied PCA model artifact: {error}"
            ) from error
        for warning in caught:
            message = f"{warning.category.__name__}: {warning.message}"
            load_warnings.append(message)
            logger.warning("Model artifact compatibility warning: %s", message)

        return DataBundle(
            data=data,
            scores=scores,
            audit=audit,
            model=model,
            model_load_warnings=tuple(load_warnings),
        )

    @staticmethod
    def _read_csv(path: Path, resource: str) -> pd.DataFrame:
        try:
            return pd.read_csv(path, low_memory=False)
        except (
            OSError,
            UnicodeDecodeError,
            pd.errors.ParserError,
            pd.errors.EmptyDataError,
        ) as error:
            raise DataValidationError(
                f"Unable to read supplied {resource} CSV: {error}"
            ) from error
