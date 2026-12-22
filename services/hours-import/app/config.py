import os
from dataclasses import dataclass

# The fixed address of the local Supabase database (`yarn sb:start`), not a secret.
LOCAL_SUPABASE_URL = "postgresql+psycopg://postgres:postgres@127.0.0.1:54322/postgres"


@dataclass(frozen=True)
class Settings:
    database_url: str
    # Creates and seeds the tables on startup. Only for the standalone PostgreSQL container:
    # in Supabase the schema belongs to `supabase/migrations`.
    bootstrap_schema: bool
    max_upload_mb: int


def load_settings() -> Settings:
    return Settings(
        database_url=os.getenv("DATABASE_URL", LOCAL_SUPABASE_URL),
        bootstrap_schema=os.getenv("BOOTSTRAP_SCHEMA", "false").lower() == "true",
        max_upload_mb=int(os.getenv("MAX_UPLOAD_MB", "5")),
    )
