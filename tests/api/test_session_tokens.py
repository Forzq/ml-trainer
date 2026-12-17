import secrets
from contextlib import closing
from http.cookies import SimpleCookie
from time import time
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app.beta.access import BetaAccess, COOKIE, REFRESH_COOKIE, digest
from app.beta.admin_access import ADMIN_COOKIE, ADMIN_REFRESH_COOKIE, AdminAccess
from app.questions.catalog import load_cards
from app.server import create_app
from test_beta import HEADERS, ORIGIN, PASSWORD, registration, settings_at


@pytest.fixture
def auth_clock(monkeypatch):
    clock = SimpleNamespace(now=int(time()))
    for module in ("access", "admin_access", "credentials"):
        monkeypatch.setattr(f"app.beta.{module}.time", SimpleNamespace(time=lambda: clock.now))
    monkeypatch.setattr("app.storage.store.load_cards", lambda: load_cards()[:1])
    return clock


@pytest.mark.parametrize(("scope", "protected", "cookie", "refresh_cookie", "days"), [
    ("beta", "/api/progress", COOKIE, REFRESH_COOKIE, 7),
    ("admin", "/api/admin/usage", ADMIN_COOKIE, ADMIN_REFRESH_COOKIE, 1),
])
def test_refresh_rotates_tokens_and_keeps_absolute_deadline(tmp_path, auth_clock, scope, protected,
                                                          cookie, refresh_cookie, days):
    start = auth_clock.now
    app = create_app(settings_at(tmp_path))
    access = BetaAccess(tmp_path / "beta.sqlite3")
    _, _, code = access.issue("Participant", 60)
    AdminAccess(access.connect).set_credentials("admin", PASSWORD)
    entry = "/api/beta/register" if scope == "beta" else "/api/admin/login"
    payload = registration(code) if scope == "beta" else {"login": "admin", "password": PASSWORD}
    refresh_path = f"/api/{scope}/refresh"
    with (TestClient(app, base_url=ORIGIN) as client,
          closing(TestClient(app, base_url=ORIGIN)) as other):
        response = client.post(entry, headers=HEADERS, json=payload)
        assert response.status_code == 200 and response.json() == {"ok": True}
        cookies = SimpleCookie()
        for header in response.headers.get_list("set-cookie"):
            cookies.load(header)
        for name, lifetime in ((cookie, 900), (refresh_cookie, days * 86400)):
            assert int(cookies[name]["max-age"]) == lifetime
            assert cookies[name]["secure"] and cookies[name]["httponly"] and cookies[name]["samesite"] == "strict"
        token, refresh = client.cookies[cookie], client.cookies[refresh_cookie]
        assert token != refresh
        with closing(access.connect()) as db:
            assert db.execute("SELECT access_digest, refresh_digest FROM auth_sessions").fetchone() == (
                digest(token), digest(refresh),
            )
        assert other.get(protected, headers={"Cookie": f"{cookie}={refresh}"}).status_code == 401
        assert other.post(refresh_path, headers=HEADERS | {"Cookie": f"{refresh_cookie}={token}"}).status_code == 401

        assert client.get(protected).status_code == 200
        auth_clock.now += 900
        assert client.get(protected).status_code == 401
        assert client.post(refresh_path, headers=HEADERS | {"Origin": "https://other.invalid"}).status_code == 403
        assert client.post(refresh_path, headers=HEADERS).status_code == 200
        assert client.cookies[cookie] != token and client.cookies[refresh_cookie] != refresh
        assert client.get(protected).status_code == 200
        assert other.post(refresh_path, headers=HEADERS | {"Cookie": f"{refresh_cookie}={refresh}"}).status_code == 401
        current = client.cookies[refresh_cookie]
        assert client.post(refresh_path, headers=HEADERS).status_code == 200
        assert client.cookies[refresh_cookie] == current

        auth_clock.now = start + days * 86400 - 10
        renewed = client.post(refresh_path, headers=HEADERS)
        assert renewed.status_code == 200
        assert all("Max-Age=10;" in header for header in renewed.headers.get_list("set-cookie"))
        auth_clock.now += 10
        assert client.get(protected).status_code == 401
        assert client.post(refresh_path, headers=HEADERS).status_code == 401


def test_logout_with_only_refresh_cookie_and_admin_password_reset_revoke_sessions(tmp_path, auth_clock):
    app = create_app(settings_at(tmp_path))
    access = BetaAccess(tmp_path / "beta.sqlite3")
    _, _, code = access.issue("Participant", 60)
    admin = AdminAccess(access.connect)
    admin.set_credentials("admin", PASSWORD)
    with (TestClient(app, base_url=ORIGIN) as client,
          closing(TestClient(app, base_url=ORIGIN)) as other):
        assert client.post("/api/beta/register", headers=HEADERS, json=registration(code)).status_code == 200
        assert client.post("/api/admin/login", headers=HEADERS, json={"login": "admin", "password": PASSWORD}).status_code == 200
        pair = f"{COOKIE}={client.cookies[COOKIE]}; {REFRESH_COOKIE}={client.cookies[REFRESH_COOKIE]}"
        cross_scope = f"{ADMIN_COOKIE}={client.cookies[COOKIE]}; {ADMIN_REFRESH_COOKIE}={client.cookies[REFRESH_COOKIE]}"
        assert other.get("/api/admin/usage", headers={"Cookie": cross_scope}).status_code == 401
        assert other.post("/api/admin/refresh", headers=HEADERS | {"Cookie": cross_scope}).status_code == 401

        auth_clock.now += 900
        client.cookies.delete(COOKIE)
        assert client.post("/api/beta/logout", headers=HEADERS).status_code == 200
        assert REFRESH_COOKIE not in client.cookies
        assert other.post("/api/beta/refresh", headers=HEADERS | {"Cookie": pair}).status_code == 401
        assert client.post("/api/admin/refresh", headers=HEADERS).status_code == 200
        admin_pair = f"{ADMIN_COOKIE}={client.cookies[ADMIN_COOKIE]}; {ADMIN_REFRESH_COOKIE}={client.cookies[ADMIN_REFRESH_COOKIE]}"
        admin.set_credentials("admin", "another admin test password", replace=True)
        assert other.get("/api/admin/usage", headers={"Cookie": admin_pair}).status_code == 401
        assert other.post("/api/admin/refresh", headers=HEADERS | {"Cookie": admin_pair}).status_code == 401


def test_legacy_admin_cookie_exchanges_once_without_extending_expiration(tmp_path, auth_clock):
    app = create_app(settings_at(tmp_path))
    access = BetaAccess(tmp_path / "beta.sqlite3")
    admin = AdminAccess(access.connect)
    admin.set_credentials("admin", PASSWORD)
    legacy = secrets.token_urlsafe(32)
    with closing(access.connect()) as db, db:
        db.execute("INSERT INTO beta_admin_sessions VALUES (?,?)", (digest(legacy), auth_clock.now + 600))
    with (TestClient(app, base_url=ORIGIN) as client,
          closing(TestClient(app, base_url=ORIGIN)) as other):
        client.cookies.set(ADMIN_COOKIE, legacy, domain="mockroom.dynv6.net", path="/")
        assert client.get("/api/admin/usage").status_code == 401
        result = client.post("/api/admin/refresh", headers=HEADERS)
        assert result.status_code == 200
        assert all("Max-Age=600;" in header for header in result.headers.get_list("set-cookie"))
        assert client.get("/api/admin/usage").status_code == 200
        assert other.post("/api/admin/refresh", headers=HEADERS | {"Cookie": f"{ADMIN_COOKIE}={legacy}"}).status_code == 401
