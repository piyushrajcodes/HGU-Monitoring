class DataValidationError(Exception):
    """Raised when supplied historical artifacts are inconsistent or invalid."""


class MissingArtifactError(Exception):
    """Raised when a required historical data or model artifact is absent."""

    def __init__(self, resource: str, message: str) -> None:
        super().__init__(message)
        self.resource = resource


class ArtifactUnavailableError(Exception):
    """Raised when an endpoint needs artifacts that failed to load at startup."""

    def __init__(self, resource: str, message: str) -> None:
        super().__init__(message)
        self.resource = resource


class UnknownTagError(Exception):
    """Raised when a request refers to a sensor tag absent from the dataset."""


class RequestValidationError(Exception):
    """Raised when a request parameter cannot be parsed or is out of range."""
