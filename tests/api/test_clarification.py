import json

import pytest
from fastapi.testclient import TestClient

from app.questions.catalog import load_cards
from app.server import create_app
from test_app import authenticated, settings_at


@pytest.mark.parametrize(("scenario", "expected"), [
    ("independent", 100),
    ("partial", 50),
    ("stream", 100),
    ("disclosed", 0),
    ("copied", 0),
    ("invented_quote", 0),
    ("no_request", 0),
    ("reference", 0),
])
def test_clarification_scoring_and_previous_dialog(tmp_path, monkeypatch, scenario, expected):
    settings = settings_at(tmp_path)
    settings.openrouter_key, settings.model = "test-key", "test-model"
    settings.llm_base_url = ""
    settings.beta_origin = ""
    cards = [card for card in load_cards() if card["topic_id"] == "classical_ml"][:2]
    monkeypatch.setattr("app.storage.store.load_cards", lambda: cards)
    quote = "Вот моё самостоятельное пояснение."
    feedback = "Почему возникает такой эффект?"
    if scenario == "copied":
        feedback = f"{quote} Почему возникает такой эффект?"
    elif scenario == "disclosed":
        feedback = "Сначала объясню правильный ответ своими словами. Как ты это понимаешь?"

    def completion(messages, operation):
        nonlocal criteria
        if operation == "evaluate":
            criteria = json.loads(messages[-1]["content"])["criteria"]
            return {
                "feedback": feedback,
                "criterion_results": [
                    {"id": item["id"], "status": "not_answered", "credit": 0, "evidence": ""}
                    for item in criteria
                ],
                "clarification_ids": [] if scenario == "no_request" else [item["id"] for item in criteria],
            }
        context = json.loads(messages[1]["content"])
        reply = {"reply": "Разберём твоё пояснение."}
        graded = messages[-1]["content"] == quote and scenario not in {"no_request", "reference"}
        assert ("clarification" in context) == graded
        if graded:
            assert messages[-2] == {"role": "assistant", "content": feedback}
            reply["clarification_results"] = [
                {"id": item["id"], "credit": 2 if scenario == "partial" else 4,
                 "evidence": "Несказанная фраза" if scenario == "invented_quote" else quote,
                 "disclosed": scenario == "disclosed"}
                for item in criteria
            ]
        return reply

    criteria = []

    def chat(_settings, messages, *, operation, parse, **_kwargs):
        return parse(json.dumps(completion(messages, operation)))

    async def deltas(_client, _settings, messages, **_kwargs):
        yield json.dumps(completion(messages, "discuss"))

    monkeypatch.setattr("app.training.evaluator.chat_completion", chat)
    monkeypatch.setattr("app.training.streaming.completion_deltas", deltas)
    with TestClient(create_app(settings)) as client:
        headers = authenticated(client)
        session = client.post("/api/sessions", headers=headers, json={"topic": "classical_ml", "count": 2}).json()
        endpoint = f"/api/sessions/{session['id']}"
        question = {"question_id": session["question"]["id"]}
        response = client.post(endpoint + "/answer", headers=headers, json={**question, "answer": "Затрудняюсь ответить."})
        assert response.json()["evaluation"]["score"] == 0
        if scenario == "reference":
            response = client.post(endpoint + "/reveal", headers=headers, json=question)
            assert "clarification_ids" not in response.json()["attempts"][0]

        body = {**question, "message": quote}
        if scenario == "stream":
            response = client.post(endpoint + "/discuss", headers={**headers, "Accept": "text/event-stream"}, json=body)
            events = [json.loads(line[5:]) for line in response.text.splitlines() if line.startswith("data:")]
            assert [event["type"] for event in events] == ["result"]
            result = events[0]["data"]
        else:
            response = client.post(endpoint + "/discuss", headers=headers, json=body)
            assert response.status_code == 200
            result = response.json()

        attempt = result["session"]["attempts"][0]
        assert attempt["score"] == expected
        assert attempt["feedback"] == feedback
        assert attempt["discussion"][0]["message"] == quote
        if expected:
            assert attempt["clarification"]["previous_score"] == 0
            assert [row["credit"] for row in attempt["criterion_results"]] == [expected // 25] * len(criteria)
        else:
            assert "clarification" not in attempt

        extra = client.post(endpoint + "/discuss", headers=headers, json={**question, "message": "А можно ещё один пример?"})
        assert extra.json()["session"]["attempts"][0]["score"] == expected
        advanced = client.post(endpoint + "/next", headers=headers, json=question).json()
        assert advanced["current_index"] == 1 and not advanced["reviewing"]
        assert client.post(endpoint + "/discuss", headers=headers, json=body).status_code == 409
        restored = client.get(endpoint).json()
        assert restored["question"] == advanced["question"]
        assert restored["attempts"][0]["score"] == expected
        assert len(restored["attempts"][0]["discussion"]) == 2
