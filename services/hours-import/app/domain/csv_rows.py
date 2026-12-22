"""Reads the CSV and checks what can be checked without the database."""

import csv
import io
import re
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import date
from decimal import ROUND_HALF_UP, Decimal
from typing import BinaryIO

HEADER = ["name", "project", "date", "hours"]
MAX_LINE_LENGTH = 10_000

# Python's own parsers also accept forms like "20261201", "1_0" or "NaN", so check the shape first.
DATE_FORMAT = re.compile(r"\d{4}-\d{2}-\d{2}", re.ASCII)
HOURS_FORMAT = re.compile(r"[+-]?(\d+(\.\d*)?|\.\d+)", re.ASCII)


class InvalidFileError(Exception):
    """The file as a whole cannot be read, so no row is imported."""


class InvalidRowError(Exception):
    """One row is wrong. The message is the reason returned to the user."""


@dataclass(frozen=True)
class CsvRow:
    line: int
    cells: list[str]


def read_rows(file: BinaryIO) -> Iterator[CsvRow]:
    """Yields one row at a time, so the file is never fully in memory."""
    # utf-8-sig also drops the invisible BOM that Excel puts before the header.
    text = io.TextIOWrapper(file, encoding="utf-8-sig", newline="")
    reader = csv.reader(_read_lines(text))

    try:
        if [cell.strip() for cell in next(reader, [])] != HEADER:
            raise InvalidFileError(f"header must be: {','.join(HEADER)}")

        # line_num is the last line read. The next record starts one line after it.
        line = reader.line_num + 1
        for cells in reader:
            if cells:  # skip blank lines
                yield CsvRow(line, [cell.strip() for cell in cells])
            line = reader.line_num + 1
    except UnicodeDecodeError as error:
        raise InvalidFileError("file must be UTF-8 encoded") from error
    except csv.Error as error:
        raise InvalidFileError("file is not a valid CSV") from error
    finally:
        text.detach()  # the caller opened the file, so the caller closes it


def _read_lines(text: io.TextIOWrapper) -> Iterator[str]:
    # Without a limit, a huge file with no line breaks would be read as one line.
    while line := text.readline(MAX_LINE_LENGTH):
        if len(line) == MAX_LINE_LENGTH:
            raise InvalidFileError("a line in the file is too long")
        yield line


def parse_date(value: str) -> date:
    try:
        if DATE_FORMAT.fullmatch(value):
            return date.fromisoformat(value)
    except ValueError:
        pass  # right shape, but not a real day, e.g. 2026-02-30
    raise InvalidRowError("invalid date")


def parse_minutes(value: str) -> int:
    if not HOURS_FORMAT.fullmatch(value):
        raise InvalidRowError("invalid hours")

    # Decimal, not float: 1.1 hours must be exactly 66 minutes.
    hours = Decimal(value)
    if hours <= 0:
        raise InvalidRowError("hours must be greater than 0")
    if hours > 24:
        raise InvalidRowError("hours must not be greater than 24")

    minutes = int((hours * 60).quantize(Decimal(1), rounding=ROUND_HALF_UP))
    if minutes == 0:
        raise InvalidRowError("hours must be at least 1 minute")
    return minutes
