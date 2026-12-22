from dataclasses import dataclass, field
from itertools import batched
from typing import BinaryIO
from uuid import UUID

from app.domain.csv_rows import (
    HEADER,
    CsvRow,
    InvalidFileError,
    InvalidRowError,
    parse_date,
    parse_minutes,
    read_rows,
)
from app.repositories.base import EntryKey, HoursRepository, NewEntry

CHUNK_ROWS = 5_000
# A bad 1 GB file could have millions of rejected rows. All are counted, only the first are listed.
MAX_LISTED_REJECTIONS = 1_000


@dataclass(frozen=True)
class RejectedRow:
    line: int
    reason: str


@dataclass
class ImportResult:
    accepted: int = 0
    rejected_count: int = 0
    rejected: list[RejectedRow] = field(default_factory=list)


def import_hours(file: BinaryIO, repository: HoursRepository) -> ImportResult:
    """Saves the good rows chunk by chunk and reports the bad ones.

    Each chunk is committed on its own. If the import stops halfway, finished chunks stay saved,
    and uploading the file again skips them as duplicates.
    """
    people = repository.people_by_name()
    projects = repository.projects_by_name()
    result = ImportResult()

    try:
        for rows in batched(read_rows(file), CHUNK_ROWS):
            _import_chunk(rows, people, projects, repository, result)
    except InvalidFileError as error:
        if result.accepted:
            raise InvalidFileError(f"{error}; {result.accepted} rows before the problem are already saved") from error
        raise
    return result


def _import_chunk(
    rows: tuple[CsvRow, ...],
    people: dict[str, list[UUID]],
    projects: dict[str, UUID],
    repository: HoursRepository,
    result: ImportResult,
) -> None:
    rejected: list[RejectedRow] = []
    candidates: list[tuple[int, NewEntry]] = []
    for row in rows:
        try:
            candidates.append((row.line, _to_entry(row, people, projects)))
        except InvalidRowError as error:
            rejected.append(RejectedRow(row.line, str(error)))

    # Must come before reading existing entries, or two uploads at once could both save them.
    # Held for one chunk only, so a big import does not block the others until it ends.
    repository.lock_imports()

    # Starts with the saved entries, earlier chunks included, and grows with each accepted row.
    # So one check finds duplicates both in the database and within the file.
    seen = repository.existing_keys({entry.key for _, entry in candidates})
    accepted: list[NewEntry] = []
    for line, entry in candidates:
        if entry.key in seen:
            rejected.append(RejectedRow(line, "duplicate"))
        else:
            seen.add(entry.key)
            accepted.append(entry)

    repository.add(accepted)
    repository.commit()

    result.accepted += len(accepted)
    result.rejected_count += len(rejected)
    rejected.sort(key=lambda row: row.line)
    result.rejected += rejected[: MAX_LISTED_REJECTIONS - len(result.rejected)]


def _to_entry(row: CsvRow, people: dict[str, list[UUID]], projects: dict[str, UUID]) -> NewEntry:
    if len(row.cells) != len(HEADER):
        raise InvalidRowError(f"expected {len(HEADER)} columns")
    name, project, day, hours = row.cells

    matches = people.get(name, [])
    if not matches:
        raise InvalidRowError("unknown person")
    # Names are not unique in Supabase. Do not guess whose hours these are.
    if len(matches) > 1:
        raise InvalidRowError("ambiguous person name")
    if project not in projects:
        raise InvalidRowError("unknown project")

    return NewEntry(EntryKey(matches[0], projects[project], parse_date(day)), parse_minutes(hours))
