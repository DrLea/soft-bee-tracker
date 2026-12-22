from collections import defaultdict
from uuid import UUID

from sqlalchemy import func, insert, select, tuple_
from sqlalchemy.orm import Session

from app.db.models import Project, Tracker, User
from app.repositories.base import EntryKey, NewEntry, SavedEntry

# Any fixed number works, as long as nothing else in the database locks on it.
IMPORT_LOCK_ID = 7_420_261_222

# A timer that was just started has no hours yet.
HAS_HOURS = Tracker.duration_minutes > 0


class TrackersRepository:
    """Stores hours in the app's `trackers` table."""

    def __init__(self, session: Session) -> None:
        self._session = session

    def people_by_name(self) -> dict[str, list[UUID]]:
        people: defaultdict[str, list[UUID]] = defaultdict(list)
        for user_id, first_name, last_name in self._session.execute(select(User.id, User.first_name, User.last_name)):
            people[_full_name(first_name, last_name)].append(user_id)
        return dict(people)

    def projects_by_name(self) -> dict[str, UUID]:
        return {name: project_id for project_id, name in self._session.execute(select(Project.id, Project.name))}

    def lock_imports(self) -> None:
        # `trackers` has no unique constraint, because people may log several entries a day in the app.
        # So imports run one at a time instead. PostgreSQL frees the lock when the transaction ends.
        self._session.execute(select(func.pg_advisory_xact_lock(IMPORT_LOCK_ID)))

    def existing_keys(self, keys: set[EntryKey]) -> set[EntryKey]:
        if not keys:
            return set()
        columns = (Tracker.user_id, Tracker.project_id, Tracker.date)
        query = select(*columns).where(tuple_(*columns).in_(keys)).distinct()
        return {EntryKey(*row) for row in self._session.execute(query)}

    def add(self, entries: list[NewEntry]) -> None:
        if entries:
            self._session.execute(insert(Tracker), [{**key._asdict(), "duration_minutes": minutes} for key, minutes in entries])

    def commit(self) -> None:
        self._session.commit()

    def list_entries(self, limit: int, offset: int) -> list[SavedEntry]:
        query = (
            select(User.first_name, User.last_name, Project.name, Tracker.date, Tracker.duration_minutes)
            .join(User, User.id == Tracker.user_id)
            .join(Project, Project.id == Tracker.project_id)
            .where(HAS_HOURS)
            # The id makes the order exact, so no entry is repeated or skipped between pages.
            .order_by(Tracker.date, User.last_name, User.first_name, Project.name, Tracker.id)
            .limit(limit)
            .offset(offset)
        )
        return [
            SavedEntry(_full_name(first_name, last_name), project, day, minutes)
            for first_name, last_name, project, day, minutes in self._session.execute(query)
        ]

    def count_entries(self) -> int:
        return self._session.scalar(select(func.count()).select_from(Tracker).where(HAS_HOURS)) or 0


def _full_name(first_name: str, last_name: str) -> str:
    return f"{first_name.strip()} {last_name.strip()}".strip()
