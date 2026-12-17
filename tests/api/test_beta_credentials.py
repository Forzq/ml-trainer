from contextlib import closing
from types import SimpleNamespace

from fastapi.testclient import TestClient

from app.beta.access import BetaAccess, COOKIE
from app.beta.passwords import password_hash
from app.questions.catalog import load_cards
from app.server import create_app
from test_beta import HEADERS, ORIGIN, PASSWORD, registration, session_from_invite, settings_at


def test_duplicate_login_does_not_consume_an_invite_or_store_plaintext(tmp_path, monkeypatch):
    monkeypatch.setattr("app.storage.store.load_cards", lambda: load_cards()[:1])
    app = create_app(settings_at(tmp_path))
    access = BetaAccess(tmp_path / "beta.sqlite3")
    _, code = access.issue_shared(2, 60)
    register = "/api/beta/register"
    with (TestClient(app, base_url=ORIGIN) as first,
          closing(TestClient(app, base_url=ORIGIN)) as second):
        assert first.post(register, headers=HEADERS, json=registration(code, "Анна")).status_code == 200
        duplicate = second.post(register, headers=HEADERS, json=registration(code, "АННА"))
        assert duplicate.status_code == 409
        assert len(access.accounts()) == 1
        assert second.post(register, headers=HEADERS, json=registration(code, "Boris")).status_code == 200
        config = second.get("/api/config").json()
        assert (config["participant_login"], config["display_name"]) == ("boris", "Boris")
        with closing(access.connect()) as db:
            records = db.execute("SELECT salt, password_hash FROM account_credentials").fetchall()
        assert len(records) == 2
        assert records[0][0] != records[1][0] and records[0][1] != records[1][1]
        assert all(len(salt) == 16 and stored == password_hash(PASSWORD, salt) for salt, stored in records)
        assert PASSWORD.encode() not in access.path.read_bytes()


def test_existing_user_keeps_progress_after_upgrade_and_password_reset(tmp_path, monkeypatch):
    monkeypatch.setattr("app.storage.store.load_cards", lambda: load_cards()[:1])
    monkeypatch.setattr("app.api.application.evaluate", lambda *args, **kwargs: {
        "score": 85, "feedback": "OK", "mode": "ai",
    })
    settings = settings_at(tmp_path, openrouter_key="test-only", model="test-model")
    access = BetaAccess(tmp_path / "beta.sqlite3")
    owner, _, original_code = access.issue("Legacy", 120)
    token = session_from_invite(access, original_code, legacy=True)
    _, _, stale_code = access.issue("", 120, account_id=owner)
    access.save_display_name(owner, "Старый профиль")
    with closing(access.connect()) as db, db:
        db.execute("DROP TABLE account_credentials")
    login = {"login": "Legacy", "password": PASSWORD}
    data = "/api/beta/credentials"
    login_path = "/api/beta/login"
    register = "/api/beta/register"
    with (TestClient(create_app(settings), base_url=ORIGIN) as original,
          closing(TestClient(original.app, base_url=ORIGIN)) as new_device,
          closing(TestClient(original.app, base_url=ORIGIN)) as recovery,
          closing(TestClient(original.app, base_url=ORIGIN)) as other):
        original.cookies.set(COOKIE, token, domain="mockroom.dynv6.net", path="/")
        assert original.get("/api/config").status_code == 401
        assert original.post("/api/beta/refresh", headers=HEADERS).status_code == 200
        assert original.get("/api/config").json()["participant_login"] is None
        session = original.post("/api/sessions", headers=HEADERS, json={"count": 1}).json()
        url = f"/api/sessions/{session['id']}/answer"
        answer = {"question_id": session["question"]["id"], "answer": "Мой старый ответ"}
        assert original.post(url, headers=HEADERS, json=answer).status_code == 200
        progress = original.get("/api/progress").json()
        assert progress["totals"]["mastered"] == 1

        assert new_device.put(data, headers=HEADERS, json=login).status_code == 401
        assert original.put(data, headers=HEADERS, json=login).status_code == 200
        assert original.put(data, headers=HEADERS, json=login).status_code == 409
        assert recovery.post(register, headers=HEADERS, json=registration(stale_code, "Legacy")).status_code == 400
        assert new_device.post(login_path, headers=HEADERS, json=login).status_code == 200
        assert new_device.get("/api/config").json()["display_name"] == "Старый профиль"
        assert new_device.get("/api/history").json()["total"] == 1
        assert new_device.get("/api/progress").json() == progress

        other_owner, _, other_invite = access.issue("Other participant", 120)
        assert other.post(register, headers=HEADERS, json=registration(other_invite, "Other")).status_code == 200
        _, _, recovery_code = access.issue("", 120, account_id=owner)
        new_password = "another test-only password"
        assert recovery.post(register, headers=HEADERS,
                             json=registration(recovery_code, "Other", new_password)).status_code == 400
        assert access.authenticate(other.cookies.get(COOKIE)) == other_owner
        assert recovery.post(register, headers=HEADERS,
                             json=registration(recovery_code, "Legacy", new_password)).status_code == 200
        assert original.get("/api/progress").status_code == new_device.get("/api/progress").status_code == 401
        assert original.post("/api/beta/refresh", headers=HEADERS).status_code == 401
        assert new_device.post("/api/beta/refresh", headers=HEADERS).status_code == 401
        assert new_device.post(login_path, headers=HEADERS, json=login).status_code == 401
        replay = registration(recovery_code, "Legacy", PASSWORD)
        assert new_device.post(register, headers=HEADERS, json=replay).status_code == 400
        assert new_device.post(login_path, headers=HEADERS,
                               json={"login": "Other", "password": new_password}).status_code == 401
        assert new_device.post(login_path, headers=HEADERS,
                               json={"login": "Other", "password": PASSWORD}).status_code == 200
        assert recovery.get("/api/progress").json() == progress
        assert access.authenticate(recovery.cookies.get(COOKIE)) == owner


def test_invalid_password_is_not_echoed_and_login_attempts_are_limited(tmp_path, monkeypatch):
    monkeypatch.setattr("app.storage.store.load_cards", lambda: load_cards()[:1])
    monkeypatch.setattr("app.beta.quotas.time", SimpleNamespace(time=lambda: 3601))
    with TestClient(create_app(settings_at(tmp_path)), base_url=ORIGIN) as client:
        secret = "test secret that must not be reflected"
        invalid = client.post("/api/beta/login", headers=HEADERS, json={"password": secret})
        assert invalid.status_code == 422 and secret not in invalid.text
        for _ in range(7):
            denied = client.post("/api/beta/login", headers=HEADERS, json={"login": "unknown", "password": secret})
            assert denied.status_code == 401 and secret not in denied.text
        limited = client.post("/api/beta/login", headers=HEADERS, json={"login": "unknown", "password": secret})
        assert limited.status_code == 429 and limited.headers["retry-after"] == "299"
