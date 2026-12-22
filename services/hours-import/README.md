# Hours import

Imports team hours from a CSV file into the tracker. A separate FastAPI service: the Next.js app does not depend on it.

## Run

From `services/hours-import`:

```bash
# With its own PostgreSQL, already containing the sample people and projects
docker compose up --build

# Or with local Supabase, so the hours show up in the app (run `yarn sb:start` first)
docker compose -f docker-compose.supabase.yml up --build
```

Both use port 8000, so run one at a time. Try it at <http://localhost:8000/docs>, or:

```bash
curl -F "file=@../../hours.csv" http://localhost:8000/imports
curl http://localhost:8000/entries
```

## Test

The tests use the PostgreSQL container and roll back everything they save. Start from an empty `trackers` table
(`docker compose down -v` clears it).

```bash
docker compose up -d db
python3.12 -m venv .venv && source .venv/bin/activate  # Windows: py -3.12 -m venv .venv; .venv\Scripts\activate
pip install -r requirements-dev.txt
pytest
```

## Good to know

- **No authentication.** The service connects directly to the database and bypasses RLS. Keep it local until it has auth.
- **Duplicates.** Any entry in `trackers` for the same person, project and date counts, including ones logged in the app.
  `trackers` has no unique constraint, so the service checks this itself and runs imports one at a time.
- **`GET /entries`** returns all logged hours in `trackers`, not only imported ones. It is paginated with `limit`
  (default 100, max 1000) and `offset`; the total is in the `X-Total-Count` header.
- **Large files.** Uploads are limited to 5 MB. Raise it with `MAX_UPLOAD_MB`, for example `MAX_UPLOAD_MB=1024`.
  Rows are saved in chunks of 5,000. If an import stops halfway, finished chunks stay saved: upload the file again
  and the saved rows are skipped as duplicates.
- **Rejected rows.** `rejected_count` counts all of them, `rejected` lists the first 1,000.
- **Schema.** In Supabase it belongs to `supabase/migrations`. The service creates tables only when `BOOTSTRAP_SCHEMA=true`.

## Structure

| Path | Purpose |
|------|---------|
| `app/api` | HTTP routes |
| `app/domain` | CSV parsing and import rules, no SQL |
| `app/repositories` | Storage interface and its `trackers` implementation |
| `app/db` | Database connector, models, standalone setup |
| `app/dependencies.py` | Dependency injection |
