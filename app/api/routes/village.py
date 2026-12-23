"""The client reports finished scenes, never account IDs, grades or friendship scores."""
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field

from app.questions.directions import Direction

Resident = Annotated[int, Field(ge=0, le=5)]


class Change(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    revision: int = Field(ge=0)


class LegacyOak(Change):
    stage: int = Field(ge=1, le=3)
    gardener: Resident


class Encounter(Change):
    actor: Resident
    partner: Resident
    kind: Literal["plant", "water", "harvest", "fireside", "wish", "pass",
                  "lake", "bench", "swing", "gazebo", "lamp", "hill", "workshop",
                  "garden", "album", "treehouse", "acorn", "butterfly", "ball",
                  "bubbles", "portrait", "surprise", "feather", "echo", "firefly"]


def create_router(app):
    router = APIRouter(prefix="/api/village")

    @router.get("")
    def village(request: Request, direction: Direction = "ml"):
        return app.state.store.village.get(request.state.owner, direction)

    @router.post("/oak")
    def migrate(request: Request, oak: LegacyOak, direction: Direction = "ml"):
        return app.state.store.village.update(
            request.state.owner, direction, oak.revision,
            legacy={"stage": oak.stage, "gardener": oak.gardener},
        )

    @router.post("/events")
    def record(request: Request, event: Encounter, direction: Direction = "ml"):
        if event.actor == event.partner:
            raise HTTPException(422, "Для встречи нужны два разных енота.")
        return app.state.store.village.update(
            request.state.owner, direction, event.revision, encounter=(event.actor, event.partner, event.kind),
        )

    return router

