from datetime import date

from pydantic import BaseModel, ConfigDict


class ResponseModel(BaseModel):
    # Lets FastAPI build the response straight from the objects the routes return.
    model_config = ConfigDict(from_attributes=True)


class HealthResponse(ResponseModel):
    status: str


class RejectedRowResponse(ResponseModel):
    line: int
    reason: str


class ImportResponse(ResponseModel):
    accepted: int
    rejected_count: int
    rejected: list[RejectedRowResponse]


class EntryResponse(ResponseModel):
    person: str
    project: str
    date: date
    minutes: int
