import re
from datetime import datetime

import pandas as pd

from app.domain.errors import RequestValidationError

DATE_ONLY = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def parse_date_range(
    start: str | None, end: str | None
) -> tuple[datetime | None, datetime | None, bool]:
    """Parse bounds; a date-only end includes that entire calendar day."""
    try:
        start_at = pd.Timestamp(start) if start else None
        end_at = pd.Timestamp(end) if end else None
    except (ValueError, TypeError) as error:
        raise RequestValidationError(f"Invalid date range: {error}") from error

    for boundary in (start_at, end_at):
        if boundary is not None and boundary.tzinfo is not None:
            raise RequestValidationError(
                "Date bounds must be timezone-naive to match the supplied timestamps."
            )
    if start_at is not None and end_at is not None and start_at > end_at:
        raise RequestValidationError("start must be earlier than or equal to end.")

    end_is_exclusive = bool(end and DATE_ONLY.fullmatch(end.strip()))
    if end_is_exclusive and end_at is not None:
        end_at += pd.Timedelta(days=1)
    return start_at, end_at, end_is_exclusive
