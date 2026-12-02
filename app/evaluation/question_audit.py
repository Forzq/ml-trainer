"""Prompts, request data, and validation for the interview question audit."""

from typing import Literal

from pydantic import BaseModel, ConfigDict


BLIND_PROMPT = """Ты редактор банка вопросов для устной подготовки ML-инженеров. Для каждой карточки
оцени только формулировку, которую услышит кандидат. Уровень и тема доступны как контекст.
Не додумывай скрытый замысел автора. Самостоятельно ответь полностью и кратко, как кандидат за 30–60 секунд,
на все явно заданные части. Для открытой задачи прими разумное допущение и назови его в ответе.
clear: цель и ожидаемая глубина ясны, даже если решений несколько.
clarify: уточнение контекста, термина или ожидаемой глубины существенно поможет кандидату.
rewrite: без изменения вопроса разумные трактовки ведут к существенно разным ответам или условие ошибочно.
Укажи конкретную неоднозначность и нейтральное уточнение без подсказки ответа только при наличии проблемы.
Для ясного вопроса поля ambiguity и clarification оставь пустыми. Ответь по-русски в заданном JSON."""

RUBRIC_PROMPT = """Ты независимо проверяешь карточки устной тренировки ML-инженеров.
Поле blind_answer — краткий ответ, написанный до раскрытия эталона и критериев. Проверь его факты
и полноту только относительно наблюдаемого question. Засчитывай корректный альтернативный подход,
а в открытой задаче — решение с явно названными разумными предположениями. Подробность эталона сама по себе
не обязательна. Объясни verdict: sufficient, incomplete либо incorrect. Укажи только существенные пробелы.
Потом отдельно проверь научную корректность и полноту самого эталона. minor — локальная неточность,
major — фактическая ошибка или пропуск, способный повлиять на оценку. При sound оставь reference_issue пустым.
Отметь по ID лишь те оцениваемые критерии, которые требуют содержательного материала вне вопроса,
содержат ошибку или так сформулированы, что разумный ответ может несправедливо потерять баллы.
Фиксируй, какой именно фрагмент критерия проблемный. Не считай калибровочные детали автоматически обязательными.
Followups обсуждаются отдельно и баллов не снимают. Предложи краткую правку вопроса, критерия или эталона
при наличии проблемы и одну наводящую реплику для тренировки, если она полезна. Иначе оставь поля пустыми.
Отвечай кратко, по-русски, в заданном JSON."""


class AuditResult(BaseModel):
    model_config = ConfigDict(extra="forbid")


class WordingReview(AuditResult):
    id: int
    verdict: Literal["clear", "clarify", "rewrite"]
    scope: str
    ambiguity: str
    clarification: str
    answer: str


class CriterionIssue(AuditResult):
    id: str
    issue: str


class RubricReview(AuditResult):
    id: int
    answer_verdict: Literal["sufficient", "incomplete", "incorrect"]
    answer_reason: str
    reference_verdict: Literal["sound", "minor", "major"]
    reference_issue: str
    criterion_issues: list[CriterionIssue]
    proposed_edit: str
    practice_hint: str


class WordingBatch(AuditResult):
    reviews: list[WordingReview]


class RubricBatch(AuditResult):
    reviews: list[RubricReview]


def wording_input(card):
    return {field: card[field] for field in ("id", "topic", "level", "question")}


def rubric_input(card, blind_answer):
    return {
        **wording_input(card),
        "reference": card["reference"],
        "criteria": [{key: criterion[key] for key in ("id", "label", "max_points")} for criterion in card["criteria"]],
        "followups": card["followups"],
        "blind_answer": blind_answer,
    }


def validate_reviews(reviews, rows):
    ids = [row.id for row in reviews]
    if sorted(ids) != sorted(row["id"] for row in rows):
        raise ValueError("Sonnet response has missing, duplicated, or unexpected question IDs")
    by_id = {row["id"]: row for row in rows}
    for review in reviews:
        if isinstance(review, WordingReview) and not review.answer.strip():
            raise ValueError("Sonnet returned an empty candidate answer")
        if isinstance(review, RubricReview):
            allowed = {item["id"] for item in by_id[review.id]["criteria"]}
            flagged = [item.id for item in review.criterion_issues]
            if len(set(flagged)) != len(flagged) or set(flagged) - allowed:
                raise ValueError("Sonnet review refers to an invalid criterion")
