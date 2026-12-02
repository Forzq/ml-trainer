"""Password verification and server-side sessions for the beta administrator."""
import hmac
import secrets
import time
from contextlib import closing
from threading import BoundedSemaphore

from app.beta.passwords import MIN_PASSWORD_LENGTH, password_hash
from app.beta.quotas import UsageLimit
from app.beta.sessions import ADMIN_REFRESH_SECONDS, Sessions, token_digest

ADMIN_COOKIE = "__Host-mockroom-admin"
ADMIN_REFRESH_COOKIE = "__Host-mockroom-admin-refresh"
ADMIN_OWNER = "1"


class AdminAccess:
    def __init__(self, connect):
        self.connect = connect
        self.password_check = BoundedSemaphore(1)
        with closing(self.connect()) as db:
            db.executescript("""
                CREATE TABLE IF NOT EXISTS beta_admin (
                    id INTEGER PRIMARY KEY CHECK(id = 1), login TEXT NOT NULL,
                    salt BLOB NOT NULL, password_hash BLOB NOT NULL
                );
                CREATE TABLE IF NOT EXISTS beta_admin_sessions (
                    digest TEXT PRIMARY KEY, expires_at INTEGER NOT NULL
                );
            """)
            self.sessions = Sessions(db, "admin", ADMIN_REFRESH_SECONDS)

    def set_credentials(self, login, password, *, replace=False):
        login = login.strip()
        if not 1 <= len(login) <= 64 or not MIN_PASSWORD_LENGTH <= len(password) <= 256:
            raise ValueError(f"Логин должен содержать до 64 символов, пароль — от {MIN_PASSWORD_LENGTH} до 256 символов.")
        salt = secrets.token_bytes(16)
        encoded = password_hash(password, salt)
        with closing(self.connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            if not replace and db.execute("SELECT 1 FROM beta_admin").fetchone():
                raise ValueError("Администратор уже настроен.")
            db.execute("""
                INSERT INTO beta_admin VALUES (1, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET login=excluded.login, salt=excluded.salt,
                    password_hash=excluded.password_hash
            """, (login, salt, encoded))
            self.sessions.revoke_owner(db, ADMIN_OWNER)
            db.execute("DELETE FROM beta_admin_sessions")

    def login(self, login, password):
        if not self.password_check.acquire(blocking=False):
            raise UsageLimit("Проверка входа занята. Попробуй через пару секунд.", 2)
        try:
            with closing(self.connect()) as db:
                row = db.execute("SELECT login, salt, password_hash FROM beta_admin").fetchone()
            if not row:
                return None
            name, salt, expected = row
            valid_password = hmac.compare_digest(password_hash(password, salt), expected)
            if not valid_password or not hmac.compare_digest(login.strip().encode(), name.encode()):
                return None
            with closing(self.connect()) as db, db:
                db.execute("BEGIN IMMEDIATE")
                valid = db.execute("SELECT 1 FROM beta_admin WHERE password_hash=?", (expected,)).fetchone()
                return self.sessions.create(db, ADMIN_OWNER, int(time.time())) if valid else None
        finally:
            self.password_check.release()

    def authenticate(self, token):
        if not token_digest(token):
            return False
        with closing(self.connect()) as db:
            return self.sessions.owner(db, token, int(time.time())) == ADMIN_OWNER

    def refresh(self, access, refresh):
        if not token_digest(refresh or access):
            return None
        with closing(self.connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            now = int(time.time())
            if refresh:
                row = self.sessions.by_refresh(db, refresh, now)
                return self.sessions.rotate(db, row, access, refresh, now) if row else None
            legacy = db.execute("""
                DELETE FROM beta_admin_sessions WHERE digest=? AND expires_at>? RETURNING expires_at
            """, (token_digest(access), now)).fetchone()
            return self.sessions.create(db, ADMIN_OWNER, now, legacy[0]) if legacy else None

    def logout(self, access, refresh):
        with closing(self.connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            self.sessions.revoke(db, access, refresh)
            db.execute("DELETE FROM beta_admin_sessions WHERE digest=?", (token_digest(access),))
