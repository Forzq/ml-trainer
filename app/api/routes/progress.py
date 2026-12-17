"""Personalized progress across the current question bank."""
from fastapi import APIRouter, Request
from app.questions.directions import Direction


def create_router(app):
    router = APIRouter()

    @router.get("/api/progress")
    def progress(request: Request, direction: Direction = "ml"):
        store = app.state.store
        return store.progress_catalog.snapshot(store.question_grades(request.state.owner, direction), direction)

    return router
