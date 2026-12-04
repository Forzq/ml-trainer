import json
from pathlib import Path
from unittest.mock import Mock, patch

from fastapi.testclient import TestClient

from app.core.config import Settings
from app.questions.catalog import load_cards
from app.search.embeddings import Embeddings
from app.server import create_app


def settings_at(path: Path):
    return Settings(data_dir=path, deepgram_key="", openai_key="", openrouter_key="", model="", embedding_model="", qdrant_url="", qdrant_key="", tts_provider="system", fish_key="")


def authenticated(client):
    return {"X-App-Token": client.get("/api/config").json()["token"]}


def test_training_stream_saves_only_valid_final_results(tmp_path, monkeypatch):
    settings = settings_at(tmp_path)
    settings.openrouter_key, settings.model = "test-key", "test-model"
    settings.llm_base_url = ""
    settings.beta_origin = ""
    phase = "broken"
    upstream_clients = []

    async def deltas(client, settings, messages, *, json_mode):
        upstream_clients.append(client)
        yield '{"feedback":"Подсказка'
        if phase == "broken":
            raise ValueError("Incomplete completion stream")
        data = json.loads(messages[-1]["content"])
        criteria = [{"id": item["id"], "status": "correct", "credit": 4, "evidence": data["student_answer"]}
                    for item in data["criteria"]]
        yield '","criterion_results":' + json.dumps(criteria) + "}"

    monkeypatch.setattr("app.training.streaming.completion_deltas", deltas)
    with TestClient(create_app(settings)) as client:
        headers = authenticated(client)
        session = client.post("/api/sessions", json={"question_id": 12}, headers=headers).json()
        endpoint = f"/api/sessions/{session['id']}"
        headers["Accept"] = "text/event-stream"
        answer = {"question_id": 12, "answer": "Смещение и разброс модели"}

        def events(response):
            assert response.headers["content-type"].startswith("text/event-stream")
            return [json.loads(line[5:]) for line in response.text.splitlines() if line.startswith("data:")]

        broken = events(client.post(endpoint + "/answer", json=answer, headers=headers))
        assert broken[0] == {"type": "text", "text": "Подсказка"}
        assert broken[-1]["type"] == "error" and broken[-1]["status"] == 502
        assert not client.get(endpoint).json()["attempts"]

        phase = "answer"
        valid = events(client.post(endpoint + "/answer", json=answer, headers=headers))
        assert valid[-1]["type"] == "result"
        assert valid[-1]["data"]["evaluation"]["score"] == 100
        assert len(client.get(endpoint).json()["attempts"]) == 1
        duplicate = events(client.post(endpoint + "/answer", json=answer, headers=headers))
        assert duplicate[-1]["status"] == 409

        async def reply(client, *args, **kwargs):
            upstream_clients.append(client)
            yield '{"reply":"Уточ'
            yield 'нение"}'

        monkeypatch.setattr("app.training.streaming.completion_deltas", reply)
        discussion = events(client.post(endpoint + "/discuss",
                                        json={"question_id": 12, "message": "Пример на дереве?"}, headers=headers))
        assert discussion[0] == {"type": "text", "text": "Уточ"}
        assert discussion[-1]["data"]["discussion"]["reply"] == "Уточнение"
        assert len(upstream_clients) == 3 and all(client is upstream_clients[0] for client in upstream_clients)
        assert not upstream_clients[0].is_closed
    assert upstream_clients[0].is_closed


def test_vectors_search_and_topics(tmp_path):
    with TestClient(create_app(settings_at(tmp_path))) as client:
        assert client.get("/").status_code == 200
        config = client.get("/api/config").json()
        assert config["cards"] == len(load_cards())
        assert config["database"] == "Qdrant Local"
        assert not config["ai"]
        found = client.get("/api/cards", params={"q": "переобучение"}).json()["cards"]
        assert found[0]["title"] == "Переобучение"
        assert "reference" not in found[0]
        rows = client.get("/api/cards", params={"topic": "classical_ml"}).json()["cards"]
        assert len(rows) == config["topics"][0]["count"]
        assert all(card["topic_id"] == "classical_ml" for card in rows)


def test_full_session_and_history_survive_restart(tmp_path):
    settings = settings_at(tmp_path)
    with TestClient(create_app(settings)) as client:
        headers = authenticated(client)
        state = client.post("/api/sessions", json={"topic": "classical_ml", "count": 2}, headers=headers).json()
        session_id = state["id"]
        assert state["total"] == 2
        response = client.post(f"/api/sessions/{session_id}/answer", headers=headers, json={
            "question_id": state["question"]["id"], "answer": "Модель запоминает шум обучающих данных и хуже работает на новых. Сравним качество с валидацией.",
        })
        assert response.status_code == 200
        result = response.json()
        assert result["evaluation"]["mode"] == "demo"
        assert result["evaluation"]["score"] == 100
        assert result["session"]["answered"] == 1
        assert result["session"]["reviewing"] and not result["session"]["completed"]
        state = client.post(f"/api/sessions/{session_id}/next", headers=headers,
                            json={"question_id": result["session"]["question"]["id"]}).json()
        response = client.post(f"/api/sessions/{session_id}/answer", headers=headers, json={"question_id": state["question"]["id"], "skip": True})
        assert not response.json()["session"]["completed"]
        assert response.json()["session"]["reviewing"]
        assert client.post(f"/api/sessions/{session_id}/next", headers=headers,
                           json={"question_id": state["question"]["id"]}).json()["completed"]
        assert client.get("/api/history").json()["sessions"][0]["completed_at"]
    with TestClient(create_app(settings)) as client:
        state = client.get(f"/api/sessions/{session_id}").json()
        assert state["completed"]
        assert len(state["attempts"]) == 2
        assert state["attempts"][0]["answer"].startswith("Модель")
        assert client.get("/api/config").json()["cards"] == len(load_cards())


def test_study_details_and_practice_a_selected_question(tmp_path):
    with TestClient(create_app(settings_at(tmp_path))) as client:
        headers = authenticated(client)
        listing = client.get("/api/cards").json()["cards"]
        question = next(card for card in listing if card["id"] == 2)
        assert question["skill_id"]
        assert not {"reference", "criteria", "study"} & question.keys()

        details = client.get("/api/cards/2").json()
        assert details["reference"]
        assert {"title", "lead", "sections"} == details["study"].keys()
        assert details["study"]["sections"]
        assert sum(item["max_points"] for item in details["criteria"]) == 100
        assert all("keywords" not in item for item in details["criteria"])
        assert client.get("/api/cards/9999").status_code == 404

        response = client.post("/api/sessions", json={"question_id": 2}, headers=headers)
        assert response.status_code == 200
        session = response.json()
        assert session["total"] == 1
        assert session["topic"] == question["topic_id"]
        assert session["question"]["id"] == 2
        assert not {"reference", "study"} & session["question"].keys()
        assert client.post("/api/sessions", json={"question_id": 9999}, headers=headers).status_code == 404
        assert client.post("/api/sessions", json={"question_id": 2, "topic": "nlp"}, headers=headers).status_code == 422


def test_validation_duplicate_answers_and_local_request_protection(tmp_path):
    with TestClient(create_app(settings_at(tmp_path))) as client:
        assert client.post("/api/sessions", json={}).status_code == 403
        headers = authenticated(client)
        assert client.post("/api/sessions", json={}, headers=dict(headers, Origin="https://example.org")).status_code == 403
        assert client.post("/api/sessions", json={"topic": "unknown"}, headers=headers).status_code == 422
        state = client.post("/api/sessions", json={"count": 1}, headers=headers).json()
        endpoint = f"/api/sessions/{state['id']}/answer"
        assert client.post(endpoint, json={"question_id": 1, "answer": " "}, headers=headers).status_code == 422
        payload = {"question_id": state["question"]["id"], "answer": "Новые данные и валидация"}
        assert client.post(endpoint, json=payload, headers=headers).status_code == 200
        assert client.post(endpoint, json=payload, headers=headers).status_code == 409
        assert client.post("/api/transcribe", files={"audio": ("a.webm", b"abc", "audio/webm")}, headers=headers).status_code == 409


def test_finish_early_and_rotating_question_selection(tmp_path):
    with TestClient(create_app(settings_at(tmp_path))) as client:
        headers = authenticated(client)
        state = client.post("/api/sessions", json={"topic": "classical_ml", "count": 2}, headers=headers).json()
        first_id = state["question"]["id"]
        client.post(f"/api/sessions/{state['id']}/answer", json={"question_id": first_id, "skip": True}, headers=headers)
        finished = client.post(f"/api/sessions/{state['id']}/finish", headers=headers).json()
        assert finished["completed"] and finished["answered"] == 1
        next_session = client.post("/api/sessions", json={"topic": "classical_ml", "count": 1}, headers=headers).json()
        assert next_session["question"]["id"] != first_id






def test_ai_response_validation_and_no_silent_demo_fallback(tmp_path, caplog):
    settings = settings_at(tmp_path)
    settings.model = "test-model"
    settings.openrouter_key = "secret-not-for-browser"
    with TestClient(create_app(settings)) as client:
        headers = authenticated(client)
        assert "secret-not-for-browser" not in client.get("/api/config").text
        state = client.post("/api/sessions", json={"count": 1}, headers=headers).json()
        endpoint = f"/api/sessions/{state['id']}/answer"
        payload = {"question_id": state["question"]["id"], "answer": "мой ответ"}
        with patch("app.integrations.openrouter.httpx.Client") as provider:
            provider.return_value.__enter__.return_value.post.return_value.status_code = 200
            provider.return_value.__enter__.return_value.post.return_value.json.return_value = {
                "choices": [{"message": {"content": '{"score":999,"feedback":"bad","covered":[],"missing":[]}'}}]
            }
            assert client.post(endpoint, json=payload, headers=headers).status_code == 502
        assert client.get(f"/api/sessions/{state['id']}").json()["answered"] == 0
        assert "Model response rejected" in caplog.text
        assert "Model call failed: operation=evaluate" in caplog.text
        assert "secret-not-for-browser" not in caplog.text
        assert "мой ответ" not in caplog.text
