from fastapi import HTTPException
from starlette.types import ASGIApp, Message, Receive, Scope, Send


class UploadLimitMiddleware:
    """Stops reading a request once it is too large.

    A check inside the route would be too late: by then the whole file is already on disk.
    """

    def __init__(self, app: ASGIApp, max_mb: int) -> None:
        self._app = app
        self._max_mb = max_mb

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        received = 0

        async def limited_receive() -> Message:
            nonlocal received
            message = await receive()
            received += len(message.get("body", b""))
            if received > self._max_mb * 1024 * 1024:
                raise HTTPException(413, f"upload must not be larger than {self._max_mb} MB")
            return message

        await self._app(scope, limited_receive, send)
