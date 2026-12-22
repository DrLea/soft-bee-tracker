from pathlib import PurePath
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, Response, UploadFile

from app.api.schemas import EntryResponse, HealthResponse, ImportResponse
from app.dependencies import Connector, Repository
from app.domain.csv_rows import InvalidFileError
from app.domain.importer import ImportResult, import_hours
from app.repositories.base import SavedEntry

# Browsers and tools disagree on the type of a .csv file. Windows with Excel sends the Excel type.
CSV_CONTENT_TYPES = {
    "text/csv",
    "application/csv",
    "application/vnd.ms-excel",
    "text/plain",
    "application/octet-stream",
}

router = APIRouter()


@router.get("/health")
def health(connector: Connector) -> HealthResponse:
    connector.ping()  # if this fails, the app-wide handler answers 503
    return HealthResponse(status="ok")


@router.post("/imports", response_model=ImportResponse)
def create_import(file: UploadFile, repository: Repository) -> ImportResult:
    _require_csv(file)
    try:
        return import_hours(file.file, repository)
    except InvalidFileError as error:
        raise HTTPException(400, str(error)) from error


@router.get("/entries", response_model=list[EntryResponse])
def list_entries(
    repository: Repository,
    response: Response,
    limit: Annotated[int, Query(ge=1, le=1000)] = 100,
    offset: Annotated[int, Query(ge=0, le=2**31)] = 0,
) -> list[SavedEntry]:
    # The total goes in a header so the body stays a plain list.
    response.headers["X-Total-Count"] = str(repository.count_entries())
    return repository.list_entries(limit, offset)


def _require_csv(file: UploadFile) -> None:
    name = file.filename or "a file without a name"
    content_type = (file.content_type or "application/octet-stream").split(";")[0].strip().lower()

    if PurePath(name).suffix.lower() != ".csv":
        raise HTTPException(415, f"Only .csv files are accepted, got {name}")
    if content_type not in CSV_CONTENT_TYPES:
        raise HTTPException(415, f"Only .csv files are accepted, but {name} was sent as {content_type}")
