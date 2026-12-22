"""App-wide error answers, so the routes do not handle these cases themselves."""

import logging

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from sqlalchemy.exc import OperationalError

logger = logging.getLogger("uvicorn.error")


def add_error_handlers(app: FastAPI) -> None:
    app.add_exception_handler(OperationalError, _database_unavailable)
    app.add_exception_handler(Exception, _unexpected_error)


def _database_unavailable(request: Request, error: Exception) -> JSONResponse:
    logger.error("Database error on %s %s", request.method, request.url.path, exc_info=error)
    return JSONResponse({"detail": "database is unavailable"}, status_code=503)


def _unexpected_error(request: Request, error: Exception) -> JSONResponse:
    # The server logs the full error by itself. The client must not see internal details.
    return JSONResponse({"detail": "internal server error"}, status_code=500)
