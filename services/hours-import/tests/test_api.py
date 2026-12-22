import pytest
from fastapi.testclient import TestClient
from httpx import Response

from app.db.connector import DatabaseConnector
from app.dependencies import get_connector
from app.domain import importer
from app.main import app, settings

# The example from the task.
EXAMPLE = """\
name,project,date,hours
Wim Workerman,Mobile App,2026-12-01,6
Wim Workerman,Website Redesign,2026-12-02,4
Iryna Shevchenko,Mobile App,2026-12-01,8
Wim Workerman,Mobile App,2026-12-01,2
Iryna Shevchenko,Unknown Project,2026-12-03,3
Wim Workerman,Mobile App,yesterday,5
Iryna Shevchenko,Website Redesign,2026-12-04,0
"""


def upload(client: TestClient, content: str) -> Response:
    return client.post("/imports", files={"file": ("hours.csv", content.encode(), "text/csv")})


def test_health(client: TestClient) -> None:
    assert client.get("/health").json() == {"status": "ok"}


def test_good_rows_are_saved_and_bad_rows_are_explained(client: TestClient) -> None:
    response = upload(client, EXAMPLE)

    assert response.status_code == 200
    assert response.json() == {
        "accepted": 3,
        "rejected_count": 4,
        "rejected": [
            {"line": 5, "reason": "duplicate"},
            {"line": 6, "reason": "unknown project"},
            {"line": 7, "reason": "invalid date"},
            {"line": 8, "reason": "hours must be greater than 0"},
        ],
    }
    assert client.get("/entries").json() == [
        {"person": "Iryna Shevchenko", "project": "Mobile App", "date": "2026-12-01", "minutes": 480},
        {"person": "Wim Workerman", "project": "Mobile App", "date": "2026-12-01", "minutes": 360},
        {"person": "Wim Workerman", "project": "Website Redesign", "date": "2026-12-02", "minutes": 240},
    ]


def test_second_upload_does_not_double_the_hours(client: TestClient) -> None:
    upload(client, EXAMPLE)
    entries = client.get("/entries").json()

    second = upload(client, EXAMPLE).json()

    assert second["accepted"] == 0
    assert [row["line"] for row in second["rejected"]] == [2, 3, 4, 5, 6, 7, 8]
    assert client.get("/entries").json() == entries


def test_rejected_row_does_not_make_the_next_one_a_duplicate(client: TestClient) -> None:
    content = (
        "name,project,date,hours\n"
        "Wim Workerman,Mobile App,2026-12-01,25\n"
        "Wim Workerman,Mobile App,2026-12-01,5\n"
    )

    assert upload(client, content).json() == {
        "accepted": 1,
        "rejected_count": 1,
        "rejected": [{"line": 2, "reason": "hours must not be greater than 24"}],
    }


def test_excel_file_keeps_its_line_numbers(client: TestClient) -> None:
    # Excel adds a BOM and CRLF line ends. Blank lines are skipped but still counted.
    content = "\ufeffname,project,date,hours\r\n\r\nNobody,Mobile App,2026-12-01,1"

    assert upload(client, content).json()["rejected"] == [{"line": 3, "reason": "unknown person"}]


def test_wrong_header_rejects_the_whole_file(client: TestClient) -> None:
    assert upload(client, "person,hours\nWim Workerman,6\n").status_code == 400


@pytest.mark.parametrize(
    ("name", "content_type"),
    [("report.xlsx", "text/csv"), ("hours.csv", "image/png")],
)
def test_only_csv_files_are_accepted(client: TestClient, name: str, content_type: str) -> None:
    response = client.post("/imports", files={"file": (name, EXAMPLE.encode(), content_type)})

    assert response.status_code == 415
    assert "Only .csv files are accepted" in response.json()["detail"]


def test_too_large_upload_is_refused(client: TestClient) -> None:
    assert upload(client, "x" * (settings.max_upload_mb * 1024 * 1024)).status_code == 413


def test_duplicates_are_found_across_chunks(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    # Line 5 repeats line 2, which is now in an earlier chunk.
    monkeypatch.setattr(importer, "CHUNK_ROWS", 2)

    result = upload(client, EXAMPLE).json()

    assert result["accepted"] == 3
    assert result["rejected"][0] == {"line": 5, "reason": "duplicate"}


def test_finished_chunks_stay_saved_when_the_file_breaks(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(importer, "CHUNK_ROWS", 2)

    response = upload(client, EXAMPLE + "x" * 20_000)

    assert response.status_code == 400
    assert "3 rows before the problem are already saved" in response.json()["detail"]
    assert len(client.get("/entries").json()) == 3


def test_rejected_list_is_capped_but_all_are_counted(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(importer, "MAX_LISTED_REJECTIONS", 2)

    result = upload(client, EXAMPLE).json()

    assert result["rejected_count"] == 4
    assert [row["line"] for row in result["rejected"]] == [5, 6]


def test_entries_are_paginated(client: TestClient) -> None:
    upload(client, EXAMPLE)
    everything = client.get("/entries").json()

    page = client.get("/entries", params={"limit": 1, "offset": 1})

    assert page.json() == everything[1:2]
    assert page.headers["X-Total-Count"] == "3"


def test_database_outage_is_503(client: TestClient) -> None:
    # Port 1: nothing listens there.
    app.dependency_overrides[get_connector] = lambda: DatabaseConnector("postgresql+psycopg://x:x@127.0.0.1:1/x")

    assert client.get("/health").status_code == 503


def test_unexpected_error_is_a_500_without_details(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    def fail(*_: object) -> None:
        raise RuntimeError("secret details")

    monkeypatch.setattr("app.api.routes.import_hours", fail)

    # By default the test client re-raises server errors instead of returning the response.
    response = upload(TestClient(app, raise_server_exceptions=False), EXAMPLE)

    assert response.status_code == 500
    assert response.json() == {"detail": "internal server error"}
