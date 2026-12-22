from datetime import date

import pytest

from app.domain.csv_rows import InvalidRowError, parse_date, parse_minutes


@pytest.mark.parametrize(("hours", "minutes"), [("6", 360), ("1.5", 90), ("1.1", 66), ("24", 1440)])
def test_hours_become_minutes(hours: str, minutes: int) -> None:
    assert parse_minutes(hours) == minutes


@pytest.mark.parametrize("hours", ["0", "-1", "24.01", "NaN", "six", "", "0.001"])
def test_bad_hours_are_rejected(hours: str) -> None:
    with pytest.raises(InvalidRowError):
        parse_minutes(hours)


def test_leap_day_is_a_real_date() -> None:
    assert parse_date("2028-02-29") == date(2028, 2, 29)


# Not a real day, wrong separators, no separators, not a date at all.
@pytest.mark.parametrize("value", ["2026-02-29", "01.12.2026", "20261201", "yesterday"])
def test_bad_dates_are_rejected(value: str) -> None:
    with pytest.raises(InvalidRowError, match="invalid date"):
        parse_date(value)
