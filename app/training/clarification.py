"""Apply credit for a single independent clarification."""

from pydantic import BaseModel, ConfigDict, Field, StrictBool, ValidationError

from app.questions.rubric import rubric_totals


class ClarificationResult(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    id: str
    credit: int = Field(strict=True, ge=1, le=4)
    evidence: str = Field(min_length=1, max_length=400)
    disclosed: StrictBool


def pending_criteria(attempt):
    if attempt.get("mode") != "ai" or attempt.get("discussion"):
        return []
    return attempt.get("clarification_ids", [])


def _normalize(text):
    return " ".join(text.casefold().split())


def apply_clarification(attempt, message, judgements):
    """Keep the original feedback and recalculate only genuinely improved criteria."""
    eligible = set(pending_criteria(attempt))
    if not eligible or not isinstance(judgements, list) or not 1 <= len(judgements) <= len(eligible):
        return None
    try:
        results = [ClarificationResult.model_validate(item) for item in judgements]
    except ValidationError:
        return None
    by_id = {item.id: item for item in results}
    if len(by_id) != len(results) or not by_id.keys() <= eligible:
        return None

    spoken = _normalize(message)
    feedback = _normalize(attempt["feedback"])
    original_answer = _normalize(attempt["answer"])
    rows = []
    improved = []
    for row in attempt["criterion_results"]:
        item = by_id.get(row["id"])
        if item and item.credit > row["credit"] and not item.disclosed:
            evidence = _normalize(item.evidence)
            if evidence and evidence in spoken and evidence not in feedback and evidence not in original_answer:
                row = dict(row, credit=item.credit, status="correct" if item.credit == 4 else "partial",
                           evidence=item.evidence, earned_points=row["max_points"] * item.credit / 4)
                improved.append(row["id"])
        rows.append(row)
    if not improved:
        return None

    return {
        **rubric_totals(rows),
        "clarification": {"previous_score": attempt["score"], "criterion_ids": improved},
    }
