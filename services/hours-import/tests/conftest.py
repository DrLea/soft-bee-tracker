import os
from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.db.bootstrap import bootstrap_schema
from app.db.connector import DatabaseConnector
from app.dependencies import get_connector, get_session
from app.main import app

TEST_DATABASE_URL = os.getenv(
    "TEST_DATABASE_URL", "postgresql+psycopg://postgres:postgres@127.0.0.1:55432/hours"
)


@pytest.fixture(scope="session")
def connector() -> Iterator[DatabaseConnector]:
    connector = DatabaseConnector(TEST_DATABASE_URL)
    bootstrap_schema(connector.engine)  # refuses to run against Supabase
    yield connector
    connector.close()


@pytest.fixture
def client(connector: DatabaseConnector) -> Iterator[TestClient]:
    """The real API and real PostgreSQL. Everything a test saves is rolled back."""
    with connector.engine.connect() as connection:
        transaction = connection.begin()
        with Session(connection, join_transaction_mode="create_savepoint") as session:
            app.dependency_overrides[get_connector] = lambda: connector
            app.dependency_overrides[get_session] = lambda: session
            # Not `with TestClient(...)`: that would run startup and connect to DATABASE_URL.
            yield TestClient(app)
            app.dependency_overrides.clear()
        transaction.rollback()
