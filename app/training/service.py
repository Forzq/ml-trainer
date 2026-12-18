"""Training session transitions, answer evaluation and follow-up discussion."""
import json
import uuid
from contextlib import aclosing, contextmanager
from functools import partial
from threading import Lock

import httpx
from anyio.to_thread import run_sync
from app.training.clarification import apply_clarification, pending_criteria
from app.training.evaluator import discussion_request, evaluation_request
from app.training.streaming import trainer_stream
from app.training.errors import TrainingError
from app.training.scope import SCOPE_REFUSAL, obvious_redirect
from app.questions.catalog import topics_for
from app.questions.directions import direction_for_topic
from app.questions.selection import select_questions
from app.integrations.openrouter import log_model_failure


MODEL_ERRORS = (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError, AttributeError)
MODEL_FAILURES = {
    "evaluate": "Модель не смогла проверить ответ. Проверь ключ, баланс и название модели. Ответ сохранён в поле ввода; можно повторить запрос.",
    "discuss": "Тренер не смог ответить. Сообщение осталось в поле ввода; можно повторить запрос.",
}


class TrainingService:
    def __init__(self, store, reader, settings, *, evaluate, discuss, stream_client, reserve_provider=None):
        self.store = store
        self.reader = reader
        self.settings = settings
        self._operations_lock = Lock()
        self._active_sessions = set()
        self.evaluate = evaluate
        self.discuss = discuss
        self.stream_client = stream_client
        self.reserve_provider = reserve_provider

    def _admit_input(self, owner, text):
        if obvious_redirect(text):
            raise TrainingError(422, SCOPE_REFUSAL)
        if self.reserve_provider and self.settings.ai_enabled:
            self.reserve_provider(owner)

    @contextmanager
    def _reserve_session(self, session_id, owner):
        key = (owner, session_id)
        with self._operations_lock:
            if key in self._active_sessions:
                raise TrainingError(409, "В этой тренировке уже выполняется запрос. Попробуй после его завершения.")
            self._active_sessions.add(key)
        try:
            yield
        finally:
            with self._operations_lock:
                self._active_sessions.remove(key)

    def new_session(self, body, *, owner=""):
        store = self.store
        topic = body.topic
        direction = body.direction
        topics = {t["id"]: t["name"] for t in topics_for(direction)}
        if topic != "all" and topic not in topics:
            raise TrainingError(422, "Неизвестная тема.")
        if body.question_id is not None:
            card = store.by_id.get(body.question_id)
            if card is None or direction_for_topic(card["topic_id"]) != direction:
                raise TrainingError(404, "Вопрос не найден.")
            if (topic not in ("all", card["topic_id"]) or body.level not in ("all", card["level"])
                    or (body.skill and body.skill != store.progress_catalog.skill_for(card["id"]))):
                raise TrainingError(422, "Вопрос не входит в выбранную тему или уровень сложности.")
            topic = card["topic_id"]
            selected = [card]
        elif body.skill:
            candidates = store.progress_catalog.cards_for(topic, body.skill)
            if candidates is None:
                raise TrainingError(422, "Неизвестная подтема для выбранного направления.")
            selected = [card for card in candidates if body.level in ("all", card["level"])]
        else:
            selected = store.search(topic=topic, level=body.level, direction=direction)
        if not selected:
            raise TrainingError(422, "Для выбранной темы и сложности пока нет вопросов.")
        # Balance eligible topics and prefer less-practiced cards within each topic.
        with store.connect() as db:
            counts = dict(db.execute("""
                SELECT a.question_id, COUNT(*) FROM attempts a JOIN sessions s ON s.id=a.session_id
                WHERE s.owner_id=? GROUP BY a.question_id
            """, (owner,)))
            selected = select_questions(selected, counts, body.count, prioritize_interviews=body.prioritize_interviews)
            session_id = str(uuid.uuid4())
            profile = {"candidate_level": body.candidate_level, "specialization": topics.get(
                topic, "DevOps" if direction == "devops" else "Общий ML / Data Science",
            )}
            snapshots = {str(card["id"]): card for card in selected}
            db.execute("INSERT INTO sessions(id,topic,question_ids,profile,question_snapshots,owner_id,direction) VALUES(?,?,?,?,?,?,?)",
                       (session_id, topic, json.dumps([c["id"] for c in selected]), json.dumps(profile, ensure_ascii=False),
                        json.dumps(snapshots, ensure_ascii=False), owner, direction))
        return self.reader.state(session_id, owner=owner)

    def _prepare_answer(self, session_id, body, owner):
        state = self.reader.state(session_id, owner=owner)
        if state["completed"]:
            raise TrainingError(409, "Эта тренировка уже завершена.")
        if state["reviewing"]:
            raise TrainingError(409, "Ответ уже разобран. Можно обсудить его в чате или перейти к следующему вопросу.")
        if body.question_id != state["question"]["id"]:
            raise TrainingError(409, "Вопрос уже изменился. Обнови тренировку.")
        text = body.answer.strip()
        if not body.skip and not text:
            raise TrainingError(422, "Напиши или запиши ответ.")
        card = self.reader.card(session_id, body.question_id, owner=owner)
        if not body.skip:
            self._admit_input(owner, text)
        return card, text, state["profile"]

    def _save_answer(self, session_id, question_id, owner, text, result):
        with self.store.connect() as db:
            db.execute("INSERT INTO attempts(session_id,question_id,answer,feedback,score,mode) VALUES(?,?,?,?,?,?)",
                       (session_id, question_id, text, json.dumps(result, ensure_ascii=False), result["score"], result["mode"]))
        return {"evaluation": result, "session": self.reader.state(session_id, owner=owner)}

    def _model_failure(self, operation, question_id, error):
        log_model_failure(operation, self.settings.trainer_model_name, question_id, error)
        return TrainingError(502, MODEL_FAILURES[operation])

    def answer(self, session_id, body, *, owner=""):
        with self._reserve_session(session_id, owner):
            card, text, profile = self._prepare_answer(session_id, body, owner)
            if body.skip:
                result = {"score": 0, "feedback": "Ориентир для ответа: " + card["reference"],
                          "covered": [], "missing": [c["label"] for c in card["criteria"]], "mode": "skipped"}
            else:
                try:
                    result = self.evaluate(card, text, self.settings, profile=profile, voice=body.voice)
                except MODEL_ERRORS as error:
                    raise self._model_failure("evaluate", body.question_id, error) from None
            return self._save_answer(session_id, body.question_id, owner, text, result)

    def _prepare_discussion(self, session_id, body, owner):
        state = self.reader.state(session_id, owner=owner)
        if state["completed"] or not state["reviewing"]:
            raise TrainingError(409, "Обсуждение доступно после разбора текущего вопроса.")
        if state["question"]["id"] != body.question_id:
            raise TrainingError(409, "Вопрос уже изменился. Обнови тренировку.")
        text = body.message.strip()
        if not text:
            raise TrainingError(422, "Напиши уточнение.")
        attempt = next(item for item in state["attempts"] if item["question"]["id"] == body.question_id)
        card = self.reader.card(session_id, body.question_id, owner=owner)
        self._admit_input(owner, text)
        return card, text, attempt, state["profile"]

    def _save_discussion(self, session_id, question_id, owner, text, result, *, attempt):
        result = dict(result)
        amendment = apply_clarification(attempt, text, result.pop("clarification_results", None))
        with self.store.connect() as db:
            db.execute("INSERT INTO discussions(session_id,question_id,message,reply,mode) VALUES(?,?,?,?,?)",
                       (session_id, question_id, text, result["reply"], result["mode"]))
            if amendment:
                db.execute("UPDATE attempts SET score=?, feedback=json_patch(feedback, ?) WHERE session_id=? AND question_id=?",
                           (amendment["score"], json.dumps(amendment, ensure_ascii=False), session_id, question_id))
        return {"discussion": result, "session": self.reader.state(session_id, owner=owner)}

    def discussion(self, session_id, body, *, owner=""):
        with self._reserve_session(session_id, owner):
            card, text, attempt, profile = self._prepare_discussion(session_id, body, owner)
            try:
                result = self.discuss(card, attempt, text, self.settings, profile=profile, voice=body.voice)
            except MODEL_ERRORS as error:
                raise self._model_failure("discuss", body.question_id, error) from None
            return self._save_discussion(session_id, body.question_id, owner, text, result, attempt=attempt)

    async def stream_turn(self, session_id, body, *, owner, reviewing):
        with self._reserve_session(session_id, owner):
            if reviewing:
                card, text, attempt, profile = await run_sync(self._prepare_discussion, session_id, body, owner)
                messages, parse = discussion_request(card, attempt, text, self.settings, profile, body.voice)
                operation, field = "discuss", "reply"
                save = partial(self._save_discussion, attempt=attempt)
                # Save the graded turn before showing a reply that may reveal the solution.
                preview_allowed = not pending_criteria(attempt)
            else:
                card, text, profile = await run_sync(self._prepare_answer, session_id, body, owner)
                messages, parse = evaluation_request(card, text, self.settings, profile, body.voice)
                operation, field, save = "evaluate", "feedback", self._save_answer
                preview_allowed = True
            result = None
            try:
                async with aclosing(trainer_stream(self.stream_client, self.settings, messages, parse, field)) as events:
                    async for event in events:
                        if event["type"] == "result":
                            result = event["data"]
                        elif preview_allowed:
                            yield event
            except MODEL_ERRORS as error:
                raise self._model_failure(operation, body.question_id, error) from None
            result = await run_sync(save, session_id, body.question_id, owner, text, result)
            yield {"type": "result", "data": result}

    def reveal_reference(self, session_id, question_id, *, owner=""):
        with self._reserve_session(session_id, owner):
            state = self.reader.state(session_id, owner=owner)
            if state["completed"] or not state["reviewing"] or state["question"]["id"] != question_id:
                raise TrainingError(409, "Разбор доступен для текущего отвеченного вопроса.")
            with self.store.connect() as db:
                db.execute("UPDATE attempts SET feedback=json_remove(feedback, '$.clarification_ids') "
                           "WHERE session_id=? AND question_id=?", (session_id, question_id))
            return self.reader.state(session_id, owner=owner)

    def next_question(self, session_id, body, *, owner=""):
        with self._reserve_session(session_id, owner):
            state = self.reader.state(session_id, owner=owner)
            if state["completed"] or not state["reviewing"]:
                raise TrainingError(409, "Сначала ответь на текущий вопрос или пропусти его.")
            if state["question"]["id"] != body.question_id:
                raise TrainingError(409, "Вопрос уже изменился. Обнови тренировку.")
            with self.store.connect() as db:
                if state["current_index"] + 1 >= state["total"]:
                    db.execute("UPDATE sessions SET completed_at=CURRENT_TIMESTAMP WHERE id=? AND owner_id=?", (session_id, owner))
                else:
                    db.execute("UPDATE sessions SET current_index=current_index+1 WHERE id=? AND owner_id=?", (session_id, owner))
            return self.reader.state(session_id, owner=owner)

    def finish(self, session_id, *, owner=""):
        with self._reserve_session(session_id, owner):
            self.reader.state(session_id, owner=owner)
            with self.store.connect() as db:
                db.execute("UPDATE sessions SET completed_at=COALESCE(completed_at,CURRENT_TIMESTAMP) WHERE id=? AND owner_id=?", (session_id, owner))
            return self.reader.state(session_id, owner=owner)
