from collections.abc import Iterator

from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session, sessionmaker


class DatabaseConnector:
    """Owns the connection pool. The only place that knows how to reach the database."""

    def __init__(self, database_url: str) -> None:
        self.engine = create_engine(database_url, pool_pre_ping=True, connect_args={"connect_timeout": 5})
        self._session_factory = sessionmaker(self.engine)

    def session(self) -> Iterator[Session]:
        """One session per request. Writers commit themselves; anything uncommitted is rolled back."""
        with self._session_factory() as session:
            yield session

    def ping(self) -> None:
        with self.engine.connect() as connection:
            connection.execute(text("select 1"))

    def close(self) -> None:
        self.engine.dispose()
