from sqlalchemy import Engine, select, text
from sqlalchemy.orm import Session

from app.db.models import Base, Project, User

PEOPLE = [("Wim", "Workerman"), ("Iryna", "Shevchenko")]
PROJECTS = ["Website Redesign", "Mobile App", "Internal Operations"]


def bootstrap_schema(engine: Engine) -> None:
    """Creates and seeds the tables in an empty standalone database. Safe to run again."""
    with Session(engine) as session, session.begin():
        # Safety: never create or seed tables in Supabase, even if the flag is set by mistake.
        if session.scalar(text("select to_regclass('auth.users') is not null")):
            raise RuntimeError("BOOTSTRAP_SCHEMA must be false when DATABASE_URL points to Supabase.")

        Base.metadata.create_all(session.connection())

        if session.scalar(select(User.id).limit(1)) is None:
            session.add_all(User(first_name=first, last_name=last) for first, last in PEOPLE)
            session.add_all(Project(name=name) for name in PROJECTS)
