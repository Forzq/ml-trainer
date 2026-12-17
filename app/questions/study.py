"""Structured study material kept separate from the grading rubric."""
from functools import lru_cache
from typing import Annotated

from pydantic import BaseModel, Field, TypeAdapter, model_validator

from app.core.config import ROOT
from app.questions.directions import Direction

StudyParagraph = Annotated[str, Field(min_length=30)]


class StudyGuide(BaseModel):
    title: str = Field(min_length=3)
    concept: str = Field(min_length=30)
    application: str = Field(min_length=30)
    example: str = Field(min_length=30)
    pitfalls: str = Field(min_length=30)


class StudySection(StudyGuide):
    questions: list[int] = Field(min_length=1)


class StudyTable(BaseModel):
    caption: str = Field(min_length=3)
    headers: list[str] = Field(min_length=2)
    rows: list[list[str]] = Field(min_length=1)

    @model_validator(mode="after")
    def match_columns(self):
        if any(len(row) != len(self.headers) for row in self.rows):
            raise ValueError("A study table row must match the column count")
        return self


class StudyArticleSection(BaseModel):
    title: str = Field(min_length=3)
    paragraphs: list[StudyParagraph] = Field(min_length=1)
    formula: str | None = None
    table: StudyTable | None = None
    flow: list[tuple[str, str]] | None = Field(default=None, min_length=2)


class StudyArticle(BaseModel):
    title: str = Field(min_length=3)
    lead: StudyParagraph
    sections: list[StudyArticleSection] = Field(min_length=1)


class StudyArticleEntry(StudyArticle):
    questions: list[int] = Field(min_length=1)


@lru_cache(maxsize=2)
def study_guides(direction: Direction = "ml"):
    path = ROOT / ("content/devops/study.json" if direction == "devops" else "content/question-study.json")
    sections = TypeAdapter(list[StudySection | StudyArticleEntry]).validate_json(path.read_bytes())
    guides = {}
    for section in sections:
        guide_type = StudyArticle if isinstance(section, StudyArticleEntry) else StudyGuide
        guide = guide_type.model_validate(section.model_dump(exclude={"questions"}, exclude_none=True))
        for question_id in section.questions:
            if question_id < 1 or question_id in guides:
                raise ValueError(f"Invalid or duplicate study question ID: {question_id}")
            guides[question_id] = guide
    return guides
