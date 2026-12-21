"""HTTP adapters for the training application service."""
import json
from contextlib import aclosing

from anyio import CancelScope
from fastapi import APIRouter, Request
from fastapi.responses import StreamingResponse
from app.api.schemas import NewSession, Answer, DiscussionMessage, NextQuestion
from app.beta.quotas import UsageLimit
from app.training.errors import TrainingError


class TurnStream(StreamingResponse):
    async def stream_response(self, send):
        try:
            await super().stream_response(send)
        finally:
            with CancelScope(shield=True):
                await self.body_iterator.aclose()


def stream_turn(training, request, session_id, body, *, reviewing):
    async def events():
        try:
            async with aclosing(training.stream_turn(
                session_id, body, owner=request.state.owner, reviewing=reviewing,
            )) as turn:
                async for event in turn:
                    yield f"data: {json.dumps(event)}\n\n"
        except (TrainingError, UsageLimit) as error:
            status, detail = (429, str(error)) if isinstance(error, UsageLimit) else (error.status_code, error.detail)
            yield f"data: {json.dumps({'type': 'error', 'status': status, 'detail': detail})}\n\n"

    return TurnStream(events(), media_type="text/event-stream")


def create_router(app):
    router = APIRouter(prefix="/api/sessions")

    @router.post("")
    def new_session(body: NewSession, request: Request):
        return app.state.training.new_session(body, owner=request.state.owner)

    @router.get("/{session_id}")
    def get_session(session_id: str, request: Request):
        return app.state.sessions.state(session_id, owner=request.state.owner)

    @router.post("/{session_id}/answer")
    def answer(session_id: str, body: Answer, request: Request):
        if app.state.settings.ai_enabled and not body.skip and request.headers.get("accept") == "text/event-stream":
            return stream_turn(app.state.training, request, session_id, body, reviewing=False)
        return app.state.training.answer(session_id, body, owner=request.state.owner)

    @router.post("/{session_id}/discuss")
    def discussion(session_id: str, body: DiscussionMessage, request: Request):
        if app.state.settings.ai_enabled and request.headers.get("accept") == "text/event-stream":
            return stream_turn(app.state.training, request, session_id, body, reviewing=True)
        return app.state.training.discussion(session_id, body, owner=request.state.owner)

    @router.post("/{session_id}/reveal")
    def reveal_reference(session_id: str, body: NextQuestion, request: Request):
        return app.state.training.reveal_reference(session_id, body.question_id, owner=request.state.owner)

    @router.post("/{session_id}/next")
    def next_question(session_id: str, body: NextQuestion, request: Request):
        return app.state.training.next_question(session_id, body, owner=request.state.owner)

    @router.post("/{session_id}/finish")
    def finish(session_id: str, request: Request):
        return app.state.training.finish(session_id, owner=request.state.owner)

    return router
