from pathlib import Path

import pytest

from app.services.portal_service import PortalService


@pytest.fixture(scope="session")
def project_root() -> Path:
    return Path(__file__).resolve().parents[2]


@pytest.fixture(scope="session")
def portal(project_root: Path) -> PortalService:
    from app.repositories.file_repository import FileRepository

    return PortalService.load(FileRepository(project_root / "data"))
