"""What the import needs from storage. Implement this to save hours somewhere else."""

from datetime import date
from typing import NamedTuple, Protocol
from uuid import UUID


class EntryKey(NamedTuple):
    """Only one imported entry may exist for each key."""

    user_id: UUID
    project_id: UUID
    date: date


class NewEntry(NamedTuple):
    key: EntryKey
    minutes: int


class SavedEntry(NamedTuple):
    person: str
    project: str
    date: date
    minutes: int


class HoursRepository(Protocol):
    def people_by_name(self) -> dict[str, list[UUID]]: ...

    def projects_by_name(self) -> dict[str, UUID]: ...

    def lock_imports(self) -> None:
        """Makes other imports wait until `commit`."""

    def existing_keys(self, keys: set[EntryKey]) -> set[EntryKey]: ...

    def add(self, entries: list[NewEntry]) -> None: ...

    def commit(self) -> None: ...

    def list_entries(self, limit: int, offset: int) -> list[SavedEntry]: ...

    def count_entries(self) -> int: ...
