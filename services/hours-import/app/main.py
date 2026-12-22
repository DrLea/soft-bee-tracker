from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.api.errors import add_error_handlers
from app.api.routes import router
from app.api.upload_limit import UploadLimitMiddleware
from app.config import load_settings
from app.db.bootstrap import bootstrap_schema
from app.db.connector import DatabaseConnector

settings = load_settings()


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    connector = DatabaseConnector(settings.database_url)
    try:
        if settings.bootstrap_schema:
            bootstrap_schema(connector.engine)
        app.state.connector = connector
        yield
    finally:
        connector.close()


app = FastAPI(title="Hours import", lifespan=lifespan)
app.add_middleware(UploadLimitMiddleware, max_mb=settings.max_upload_mb)
add_error_handlers(app)
app.include_router(router)
