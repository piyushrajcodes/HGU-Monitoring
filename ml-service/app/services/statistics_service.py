import pandas as pd

from app.domain.errors import RequestValidationError
from app.services.data_service import DataService, HistoricalData
from app.services.date_range import parse_date_range


class StatisticsService:
    """Historical statistics and time-series readings for sensor tags."""

    def list_tags(
        self,
        history: HistoricalData,
        search: str = "",
        limit: int = 300,
        offset: int = 0,
    ) -> dict:
        if limit < 1 or limit > 1000 or offset < 0:
            raise RequestValidationError(
                "limit must be 1..1000 and offset must be non-negative."
            )
        tag_ids = [
            tag_id
            for tag_id in DataService.tags(history)
            if search.casefold() in tag_id.casefold()
        ]
        total = len(tag_ids)
        items = []
        for tag_id in tag_ids[offset : offset + limit]:
            item = self.statistics(history, tag_id)
            item["data_type"] = str(history.data[tag_id].dtype)
            item["missing_value_percentage"] = item["current_missing_percentage"]
            items.append(item)
        return {"total": total, "items": items}

    def statistics(self, history: HistoricalData, tag_id: str) -> dict:
        DataService.require_tag(history, tag_id)
        values = history.data[tag_id]
        numeric = pd.to_numeric(values, errors="coerce")
        audit = history.audit.loc[history.audit["tag_id"] == tag_id]
        source_missing = (
            int(audit.iloc[0]["missing_original"]) if not audit.empty else 0
        )
        count = int(numeric.notna().sum())
        return {
            "tag_id": tag_id,
            "count": count,
            "minimum": float(numeric.min()) if count else None,
            "maximum": float(numeric.max()) if count else None,
            "mean": float(numeric.mean()) if count else None,
            "median": float(numeric.median()) if count else None,
            "standard_deviation": float(numeric.std()) if count > 1 else 0.0,
            "current_missing_count": int(numeric.isna().sum()),
            "current_missing_percentage": float(numeric.isna().mean()),
            "source_missing_count": source_missing,
            "source_missing_percentage": (
                source_missing / len(numeric) if len(numeric) else 0.0
            ),
            "constant_candidate": bool(numeric.nunique(dropna=True) <= 1),
        }

    def history(
        self,
        history: HistoricalData,
        tag_id: str,
        start: str | None = None,
        end: str | None = None,
        limit: int = 5000,
        offset: int = 0,
    ) -> dict:
        DataService.require_tag(history, tag_id)
        if limit < 1 or limit > 20000 or offset < 0:
            raise RequestValidationError(
                "limit must be 1..20000 and offset must be non-negative."
            )
        timestamps = history.data["Timestamp"]
        mask = pd.Series(True, index=history.data.index)
        start_at, end_at, end_is_exclusive = parse_date_range(start, end)
        if start_at is not None:
            mask &= timestamps >= start_at
        if end_at is not None:
            mask &= timestamps < end_at if end_is_exclusive else timestamps <= end_at
        selected = history.data.loc[mask, ["Timestamp", tag_id]]
        total = len(selected)
        selected = selected.iloc[offset : offset + limit]
        rows = [
            {
                "timestamp": timestamp.isoformat(),
                "value": None if pd.isna(value) else float(value),
            }
            for timestamp, value in selected.itertuples(index=False, name=None)
        ]
        return {"tag_id": tag_id, "total": total, "items": rows}
