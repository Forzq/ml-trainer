"""Structured study material kept separate from the grading rubric."""
from functools import lru_cache

from pydantic import BaseModel, Field, TypeAdapter

from app.core.config import ROOT


class StudyGuide(BaseModel):
    title: str = Field(min_length=3)
    concept: str = Field(min_length=30)
    application: str = Field(min_length=30)
    example: str = Field(min_length=30)
    pitfalls: str = Field(min_length=30)


class StudySection(StudyGuide):
    questions: list[int] = Field(min_length=1)


@lru_cache(maxsize=1)
def study_guides():
    path = ROOT / "content/question-study.json"
    sections = TypeAdapter(list[StudySection]).validate_json(path.read_bytes())
    guides = {}
    for section in sections:
        guide = StudyGuide(**section.model_dump(exclude={"questions"}))
        for question_id in section.questions:
            if question_id < 1 or question_id in guides:
                raise ValueError(f"Invalid or duplicate study question ID: {question_id}")
            guides[question_id] = guide
    return guides
