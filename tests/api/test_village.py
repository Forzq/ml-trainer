from contextlib import closing

from fastapi.testclient import TestClient

from app.beta.access import BetaAccess
from app.questions.catalog import load_cards
from app.server import create_app
from test_beta import HEADERS, ORIGIN, registration, settings_at


def test_village_scoped_save_and_legacy_import(tmp_path, monkeypatch):
    monkeypatch.setattr("app.storage.store.load_cards", lambda: load_cards()[:2])
    app = create_app(settings_at(tmp_path))
    auth = BetaAccess(tmp_path / "beta.sqlite3")
    with TestClient(app, base_url=ORIGIN) as first, closing(TestClient(app, base_url=ORIGIN)) as other:
        assert first.get("/api/village").status_code == 401
        for client, login in ((first, "first"), (other, "other")):
            _, _, invite = auth.issue(login, 30)
            assert client.post("/api/beta/register", headers=HEADERS, json=registration(invite, login)).is_success
        initial = first.get("/api/village").json()
        oak = {"stage": 2, "gardener": 4, "revision": 0}
        assert first.post("/api/village/oak", headers=HEADERS, json=oak).json()["stage"] == 2
        event = {"actor": 4, "partner": 1, "kind": "water", "revision": 1}
        path = "/api/village/events"
        assert first.post(path, json=event).status_code == 403
        result = first.post(path, headers=HEADERS, json=event).json()
        assert result["stage"] == 3 and result["gardener"] == 1
        assert result["affinity"][4][1] > result["affinity"][1][4] > 0
        assert result["memories"][1] == result["memories"][4] == result["events"]
        assert first.post(path, headers=HEADERS, json=event).json() == result
        assert first.post("/api/village/oak", headers=HEADERS, json=oak).json() == result
        assert other.get("/api/village").json() == initial
        assert first.get("/api/village?direction=devops").json() == initial
        for invalid in [{"actor": 1}, {"actor": 6}, {"partner": -1}, {"kind": "unknown"}, {"owner_id": "other"}]:
            assert first.post(path, headers=HEADERS, json=event | invalid).status_code == 422
        assert first.get("/api/progress").json()["totals"]["mastered"] == 0
        cookies = first.cookies
    with TestClient(create_app(settings_at(tmp_path)), base_url=ORIGIN, cookies=cookies) as again:
        assert again.get("/api/village").json() == result


def test_village_keeps_bounded_memories_without_changing_training(tmp_path, monkeypatch):
    monkeypatch.setattr("app.storage.store.load_cards", lambda: load_cards()[:1])
    with TestClient(create_app(settings_at(tmp_path, beta_origin=""))) as client:
        headers = {"X-App-Token": client.get("/api/config").json()["token"]}
        path = "/api/village/events"
        event = {"actor": 0, "partner": 1, "kind": "harvest", "revision": 0}
        assert client.post(path, headers=headers, json=event).json()["revision"] == 0
        for i in range(16):
            event.update(kind="lake" if i % 2 else "bench", revision=i)
            state = client.post(path, headers=headers, json=event).json()
        assert len(state["events"]) == 12
        assert len(state["memories"][0]) == 5 and not state["memories"][2]
        assert state["revision"] == 16 and state["stage"] == 0
        assert state["events"][0]["kind"] == "lake"

