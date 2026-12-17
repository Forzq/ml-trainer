"""Question search endpoints."""
from typing import Literal
import httpx
from fastapi import APIRouter, HTTPException
from app.questions.directions import Direction, direction_for_topic
from app.questions.study import study_guides
from app.training.reader import public_card

def create_router(app):
    router = APIRouter()

    @router.get("/api/cards")
    def cards(q: str = "", topic: str = "all", level: Literal["all", "Junior", "Middle", "Senior"] = "all",
              direction: Direction = "ml"):
        if len(q) > 500:
            raise HTTPException(422, "Поисковый запрос слишком длинный.")
        try:
            rows = app.state.store.search(q, topic, level, direction=direction)
        except httpx.HTTPError:
            raise HTTPException(502, "Сервис векторизации недоступен. Проверь настройки embeddings.")
        return {"cards": [
            dict(public_card(card), skill_id=app.state.store.progress_catalog.skill_for(card["id"]),
                 **({"similarity": card["similarity"]} if "similarity" in card else {}))
            for card in rows
        ]}

    @router.get("/api/cards/{question_id}")
    def card_details(question_id: int, direction: Direction = "ml"):
        card = app.state.store.by_id.get(question_id)
        if card is None or direction_for_topic(card["topic_id"]) != direction:
            raise HTTPException(404, "Вопрос не найден.")
        return {
            **public_card(card),
            "reference": card["reference"],
            "criteria": [{key: item[key] for key in ("label", "max_points")} for item in card["criteria"]],
            "study": study_guides(direction).get(question_id),
            "mock_sources": card.get("mock_sources", []),
            "github_sources": card.get("github_sources", []),
            "interview_evidence": card.get("interview_evidence", []),
        }

    return router
