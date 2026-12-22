import json
import sqlite3
from contextlib import closing

from fastapi.testclient import TestClient

from app.questions.catalog import load_cards
from app.questions.study import study_guides
from app.server import create_app
from test_app import authenticated, settings_at


def test_devops_bank_and_sessions_are_separate_from_existing_ml_history(tmp_path):
    settings = settings_at(tmp_path)
    settings.beta_origin = ""
    settings.llm_base_url = ""
    with closing(sqlite3.connect(tmp_path / "history.sqlite3")) as db, db:
        db.executescript("""
            CREATE TABLE sessions (
                id TEXT PRIMARY KEY, topic TEXT NOT NULL, question_ids TEXT NOT NULL,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, completed_at TEXT
            );
            INSERT INTO sessions(id, topic, question_ids) VALUES ('old-ml', 'all', '[1]');
        """)

    with TestClient(create_app(settings)) as client:
        headers = authenticated(client)
        bank = load_cards(direction="devops")
        identifiers = {card["id"] for card in bank}
        assert identifiers == study_guides("devops").keys()
        config = client.get("/api/config?direction=devops").json()
        assert len(config["topics"]) == 6 and config["cards"] == len(identifiers)
        for topic in config["topics"]:
            assert all(topic["levels"].values())
        assert client.get("/api/config").json()["cards"] == len(load_cards())
        assert client.get("/api/sessions/old-ml").json()["direction"] == "ml"
        devops = client.get("/api/cards?direction=devops").json()["cards"]
        assert {card["id"] for card in devops} == identifiers
        assert all(card["difficulty"] and card["skill_id"] for card in devops)
        question = next(card for card in bank if card.get("interview_evidence"))
        detail = client.get(f"/api/cards/{question['id']}?direction=devops").json()
        assert detail["study"]["sections"] and detail["interview_evidence"]
        assert client.get(f"/api/cards/{question['id']}").status_code == 404
        assert client.get("/api/cards/1?direction=devops").status_code == 404

        mixed = client.post("/api/sessions", headers=headers, json={"direction": "devops", "question_id": 1})
        assert mixed.status_code == 404
        mixed = client.post("/api/sessions", headers=headers, json={"direction": "devops", "topic": "classical_ml"})
        assert mixed.status_code == 422
        created = client.post("/api/sessions", headers=headers, json={"direction": "devops", "count": 6})
        assert created.status_code == 200
        session = created.json()
        assert session["direction"] == "devops"
        with client.app.state.store.connect() as db:
            ids = db.execute("SELECT question_ids FROM sessions WHERE id=?", (session["id"],)).fetchone()[0]
            assert set(json.loads(ids)) <= identifiers
        response = client.post(f"/api/sessions/{session['id']}/answer", headers=headers, json={
            "question_id": session["question"]["id"], "answer": "Сначала проверю логи и убедюсь, что сервис запущен.",
        })
        assert response.status_code == 200

        assert client.get("/api/history").json()["sessions"][0]["id"] == "old-ml"
        assert client.get("/api/history?direction=devops").json()["sessions"][0]["id"] == session["id"]
        assert client.get("/api/stats").json()["answered"] == 0
        assert client.get("/api/stats?direction=devops").json()["answered"] == 1
        assert client.get("/api/progress").json()["totals"]["attempted"] == 0
        assert client.get("/api/progress?direction=devops").json()["totals"]["attempted"] == 1
