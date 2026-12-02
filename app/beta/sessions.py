"""Hashed access and refresh tokens with an absolute per-session deadline."""
import hashlib
import secrets
from dataclasses import dataclass

ACCESS_SECONDS = 15 * 60
PARTICIPANT_REFRESH_SECONDS = 7 * 86400
ADMIN_REFRESH_SECONDS = 86400


def digest(value):
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def token_digest(token):
    return digest(token) if token and len(token) == 43 and token.isascii() else None


@dataclass(frozen=True)
class SessionTokens:
    access: str
    refresh: str
    access_seconds: int
    refresh_seconds: int


class Sessions:
    def __init__(self, db, scope, refresh_seconds):
        self.scope = scope
        self.refresh_seconds = refresh_seconds
        db.executescript("""
            CREATE TABLE IF NOT EXISTS auth_sessions (
                scope TEXT NOT NULL, owner_id TEXT NOT NULL, access_digest TEXT NOT NULL UNIQUE,
                refresh_digest TEXT NOT NULL UNIQUE, access_expires_at INTEGER NOT NULL,
                expires_at INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS auth_sessions_owner ON auth_sessions (scope, owner_id);
            CREATE INDEX IF NOT EXISTS auth_sessions_expiry ON auth_sessions (expires_at);
        """)

    def create(self, db, owner, now, deadline=None):
        expiry = min(deadline, now + self.refresh_seconds) if deadline is not None else now + self.refresh_seconds
        access_expiry = min(now + ACCESS_SECONDS, expiry)
        tokens = SessionTokens(secrets.token_urlsafe(32), secrets.token_urlsafe(32),
                               access_expiry - now, expiry - now)
        db.execute("DELETE FROM auth_sessions WHERE expires_at<=?", (now,))
        db.execute("INSERT INTO auth_sessions VALUES (?,?,?,?,?,?)",
                   (self.scope, owner, digest(tokens.access), digest(tokens.refresh), access_expiry, expiry))
        return tokens

    def owner(self, db, access, now):
        row = db.execute("""
            SELECT owner_id FROM auth_sessions
            WHERE scope=? AND access_digest=? AND access_expires_at>? AND expires_at>?
        """, (self.scope, token_digest(access), now, now)).fetchone()
        return row[0] if row else None

    def by_refresh(self, db, refresh, now):
        return db.execute("""
            SELECT owner_id, expires_at, access_digest, access_expires_at FROM auth_sessions
            WHERE scope=? AND refresh_digest=? AND expires_at>?
        """, (self.scope, token_digest(refresh), now)).fetchone()

    def rotate(self, db, row, access, refresh, now):
        owner, expiry, access_hash, access_expiry = row
        # Another request may already have renewed access in this browser.
        if token_digest(access) == access_hash and access_expiry > now:
            return SessionTokens(access, refresh, access_expiry - now, expiry - now)
        self.revoke(db, None, refresh)
        return self.create(db, owner, now, expiry)

    def revoke(self, db, access, refresh):
        db.execute("DELETE FROM auth_sessions WHERE scope=? AND (access_digest=? OR refresh_digest=?)",
                   (self.scope, token_digest(access), token_digest(refresh)))

    def revoke_owner(self, db, owner):
        db.execute("DELETE FROM auth_sessions WHERE scope=? AND owner_id=?", (self.scope, owner))
