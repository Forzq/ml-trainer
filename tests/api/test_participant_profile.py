from contextlib import closing
from io import BytesIO

from fastapi.testclient import TestClient
from PIL import Image, PngImagePlugin

from app.beta.access import BetaAccess, COOKIE, REFRESH_COOKIE
from app.beta.profile_avatars import AVATAR_COUNT, MAX_AVATAR_BYTES
from app.questions.catalog import load_cards
from app.server import create_app
from test_beta import HEADERS, ORIGIN, PASSWORD, registration, settings_at


def test_participant_avatar_is_stable_and_saved_per_account(tmp_path, monkeypatch):
    monkeypatch.setattr("app.storage.store.load_cards", lambda: load_cards()[:1])
    access = BetaAccess(tmp_path / "beta.sqlite3")
    _, _, invite = access.issue("First", 60)
    _, _, other_invite = access.issue("Second", 60)
    app = create_app(settings_at(tmp_path))
    avatar_path = "/api/beta/profile/avatar"
    with (TestClient(app, base_url=ORIGIN) as first,
          closing(TestClient(app, base_url=ORIGIN)) as other,
          closing(TestClient(app, base_url=ORIGIN)) as new_device):
        assert first.put(avatar_path, headers=HEADERS, json={"avatar": 0}).status_code == 401
        assert first.post("/api/beta/register", headers=HEADERS, json=registration(invite, "first")).status_code == 200
        assert other.post("/api/beta/register", headers=HEADERS, json=registration(other_invite, "second")).status_code == 200
        original = first.get("/api/config").json()["participant_avatar"]
        second = other.get("/api/config").json()["participant_avatar"]
        assert 0 <= original < AVATAR_COUNT
        assert first.get("/api/config").json()["participant_avatar"] == original
        for invalid in (-1, AVATAR_COUNT, True, "2"):
            assert first.put(avatar_path, headers=HEADERS, json={"avatar": invalid}).status_code == 422
        chosen = (original + 1) % AVATAR_COUNT
        assert first.put(avatar_path, headers=HEADERS, json={"avatar": chosen}).json() == {"avatar": chosen}
        assert first.get("/api/config").json()["participant_avatar"] == chosen
        assert other.get("/api/config").json()["participant_avatar"] == second
        credentials = {"login": "first", "password": PASSWORD}
        assert new_device.post("/api/beta/login", headers=HEADERS, json=credentials).status_code == 200
        assert new_device.get("/api/config").json()["participant_avatar"] == chosen


def test_custom_avatar_is_normalized_private_and_replaced_by_a_preset(tmp_path, monkeypatch):
    monkeypatch.setattr("app.storage.store.load_cards", lambda: load_cards()[:1])
    access = BetaAccess(tmp_path / "beta.sqlite3")
    owner, _, invite = access.issue("First", 60)
    _, _, other_invite = access.issue("Second", 60)
    app = create_app(settings_at(tmp_path))
    path = "/api/beta/profile/avatar/image"
    with BytesIO() as raw:
        info = PngImagePlugin.PngInfo()
        info.add_text("Comment", "private metadata from the original photo")
        Image.new("RGBA", (480, 300), (120, 35, 185, 140)).save(raw, format="PNG", pnginfo=info)
        upload = {"image": ("avatar.png", raw.getvalue(), "image/png")}

    with (TestClient(app, base_url=ORIGIN) as first,
          closing(TestClient(app, base_url=ORIGIN)) as other,
          closing(TestClient(app, base_url=ORIGIN)) as new_device):
        assert first.put(path, headers=HEADERS, files=upload).status_code == 401
        assert first.post("/api/beta/register", headers=HEADERS, json=registration(invite, "first")).status_code == 200
        assert other.post("/api/beta/register", headers=HEADERS, json=registration(other_invite, "second")).status_code == 200
        assert first.get(path).status_code == 404
        assert first.put(path, headers=HEADERS, files=upload).status_code == 200
        assert first.get("/api/config").json()["participant_avatar_custom"] is True
        image = first.get(path)
        assert image.headers["content-type"] == "image/webp" and image.headers["cache-control"] == "no-store"
        with Image.open(BytesIO(image.content)) as saved:
            assert saved.format == "WEBP" and saved.size == (256, 256) and saved.mode == "RGBA"
            assert "Comment" not in saved.info and not saved.getexif()
        assert other.get(path, params={"account_id": owner}).status_code == 404
        assert first.put(path, headers=HEADERS, files={
            "image": ("avatar.png", b"<svg></svg>", "image/png"),
        }).status_code == 422
        assert first.put(path, headers=HEADERS, files={
            "image": ("avatar.png", b"x" * (MAX_AVATAR_BYTES + 1), "image/png"),
        }).status_code == 413
        assert new_device.get(path).status_code == 401
        assert new_device.post("/api/beta/login", headers=HEADERS,
                               json={"login": "first", "password": PASSWORD}).status_code == 200
        assert new_device.get(path).content == image.content
        assert new_device.put("/api/beta/profile/avatar", headers=HEADERS, json={"avatar": 3}).status_code == 200
        assert first.get(path).status_code == 404
        config = first.get("/api/config").json()
        assert config["participant_avatar"] == 3 and config["participant_avatar_custom"] is False


def test_password_change_keeps_current_browser_and_revokes_old_sessions(tmp_path, monkeypatch):
    monkeypatch.setattr("app.storage.store.load_cards", lambda: load_cards()[:1])
    access = BetaAccess(tmp_path / "beta.sqlite3")
    owner, _, invite = access.issue("First", 60)
    app = create_app(settings_at(tmp_path))
    path = "/api/beta/profile/password"
    updated = "Full-8!!"
    with (TestClient(app, base_url=ORIGIN) as first,
          closing(TestClient(app, base_url=ORIGIN)) as old_device):
        assert first.post("/api/beta/register", headers=HEADERS, json=registration(invite, "first")).status_code == 200
        credentials = {"login": "first", "password": PASSWORD}
        assert old_device.post("/api/beta/login", headers=HEADERS, json=credentials).status_code == 200
        _, _, recovery = access.issue("", 60, account_id=owner)
        old_access = first.cookies[COOKIE]
        old_refresh = first.cookies[REFRESH_COOKIE]
        assert first.put(path, headers=HEADERS, json={"current_password": "wrong", "new_password": updated}).status_code == 400
        assert first.put(path, headers=HEADERS, json={"current_password": PASSWORD, "new_password": updated[:-1]}).status_code == 422
        assert first.cookies[COOKIE] == old_access
        valid = first.put(path, headers=HEADERS, json={"current_password": PASSWORD, "new_password": updated})
        assert valid.status_code == 200 and valid.json() == {"ok": True}
        assert first.cookies[COOKIE] != old_access and first.cookies[REFRESH_COOKIE] != old_refresh
        assert first.get("/api/config").json()["participant_login"] == "first"
        assert old_device.get("/api/config").status_code == 401
        assert old_device.post("/api/beta/refresh", headers=HEADERS).status_code == 401
        assert old_device.post("/api/beta/login", headers=HEADERS, json=credentials).status_code == 401
        assert old_device.post("/api/beta/register", headers=HEADERS,
                               json=registration(recovery, "first", updated)).status_code == 400
        assert old_device.post("/api/beta/login", headers=HEADERS,
                               json=credentials | {"password": updated}).status_code == 200
