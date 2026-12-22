"""Dependency injection: routes ask for these types and never build them.

Tests, or another storage, replace `get_repository` through `app.dependency_overrides`.
"""

from collections.abc import Iterator
from typing import Annotated

from fastapi import Depends, Request
from sqlalchemy.orm import Session

from app.db.connector import DatabaseConnector
from app.repositories.base import HoursRepository
from app.repositories.trackers import TrackersRepository


def get_connector(request: Request) -> DatabaseConnector:
    return request.app.state.connector


Connector = Annotated[DatabaseConnector, Depends(get_connector)]


def get_session(connector: Connector) -> Iterator[Session]:
    yield from connector.session()


DbSession = Annotated[Session, Depends(get_session)]


def get_repository(session: DbSession) -> HoursRepository:
    return TrackersRepository(session)


Repository = Annotated[HoursRepository, Depends(get_repository)]
