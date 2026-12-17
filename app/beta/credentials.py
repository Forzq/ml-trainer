"""Participant password registration, upgrade, recovery and sign-in."""
import hmac
import re
import secrets
import time
from contextlib import closing, contextmanager
from threading import BoundedSemaphore

from app.beta.passwords import MIN_PASSWORD_LENGTH, password_hash
from app.beta.quotas import UsageLimit

LOGIN_PATTERN = re.compile(r"[a-zа-яё0-9][a-zа-яё0-9_.-]{2,31}")


class CredentialError(ValueError):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


class ParticipantCredentials:
    def __init__(self, access):
        self.access = access
        self.password_slot = BoundedSemaphore(1)
        self.dummy_salt = secrets.token_bytes(16)
        with closing(access.connect()) as db:
            db.execute("""
                CREATE TABLE IF NOT EXISTS account_credentials (
                    account_id TEXT PRIMARY KEY REFERENCES accounts(id),
                    login TEXT NOT NULL UNIQUE, salt BLOB NOT NULL, password_hash BLOB NOT NULL
                )
            """)

    @contextmanager
    def _password_slot(self):
        if not self.password_slot.acquire(blocking=False):
            raise UsageLimit("Проверка входа занята. Попробуй через пару секунд.", 2)
        try:
            yield
        finally:
            self.password_slot.release()

    @staticmethod
    def _login_name(login):
        login = login.strip()
        if not LOGIN_PATTERN.fullmatch(login.lower()):
            raise CredentialError(422, "Логин: 3–32 символа, русские или латинские буквы, цифры, точка, дефис или подчёркивание.")
        return login

    @staticmethod
    def _new_password(password):
        if not MIN_PASSWORD_LENGTH <= len(password) <= 256 or not password.isprintable() or not password.strip():
            raise CredentialError(422, f"Придумай пароль для Mockroom длиной от {MIN_PASSWORD_LENGTH} до 256 символов.")
        salt = secrets.token_bytes(16)
        return salt, password_hash(password, salt)

    def login_for(self, account_id):
        with closing(self.access.connect()) as db:
            row = db.execute("SELECT login FROM account_credentials WHERE account_id=?", (account_id,)).fetchone()
        return row[0] if row else None

    def logins(self):
        with closing(self.access.connect()) as db:
            return dict(db.execute("SELECT account_id, login FROM account_credentials"))

    def register(self, code, login, password):
        """Claim the invitation and store credentials in one SQLite transaction."""
        login = self._login_name(login)
        with self._password_slot():
            salt, encoded = self._new_password(password)
            with closing(self.access.connect()) as db, db:
                db.execute("BEGIN IMMEDIATE")
                now = int(time.time())
                account_id = self.access.claim_invite(db, code, now)
                if account_id is None:
                    raise CredentialError(400, "Приглашение недействительно, просрочено или все места заняты.")
                self._save(db, account_id, login, salt, encoded, allow_reset=True)
                return self.access.open_session(db, account_id, now)

    def upgrade(self, token, login, password):
        """Add credentials to the owner of an existing signed-in beta session."""
        login = self._login_name(login)
        with self._password_slot():
            salt, encoded = self._new_password(password)
            with closing(self.access.connect()) as db, db:
                db.execute("BEGIN IMMEDIATE")
                account_id = self.access.session_owner(db, token, int(time.time()))
                if account_id is None:
                    raise CredentialError(401, "Войди в свой аккаунт.")
                self._save(db, account_id, login, salt, encoded)

    def change_password(self, token, current_password, new_password):
        with self._password_slot():
            with closing(self.access.connect()) as db:
                account_id = self.access.session_owner(db, token, int(time.time()))
                if account_id is None:
                    raise CredentialError(401, "Войди в свой аккаунт.")
                row = db.execute("SELECT login, salt, password_hash FROM account_credentials WHERE account_id=?",
                                 (account_id,)).fetchone()
            if row is None:
                raise CredentialError(409, "Сначала настрой пароль для аккаунта.")
            login, salt, expected = row
            if not current_password.isprintable() or not hmac.compare_digest(password_hash(current_password, salt), expected):
                raise CredentialError(400, "Текущий пароль неверный.")
            salt, encoded = self._new_password(new_password)
            with closing(self.access.connect()) as db, db:
                db.execute("BEGIN IMMEDIATE")
                now = int(time.time())
                if self.access.session_owner(db, token, now) != account_id:
                    raise CredentialError(401, "Войди в свой аккаунт.")
                self._save(db, account_id, login, salt, encoded, allow_reset=True)
                return self.access.open_session(db, account_id, now)

    def _save(self, db, account_id, nickname, salt, encoded, *, allow_reset=False):
        login = nickname.lower()
        current = db.execute("SELECT login FROM account_credentials WHERE account_id=?", (account_id,)).fetchone()
        if current:
            if not allow_reset:
                raise CredentialError(409, "У этого аккаунта уже есть логин и пароль.")
            if current[0] != login:
                raise CredentialError(400, "Для восстановления введи прежний логин.")
            db.execute("UPDATE account_credentials SET salt=?, password_hash=? WHERE account_id=?",
                       (salt, encoded, account_id))
            self.access.revoke_sessions(db, account_id)
        else:
            created = db.execute("""
                INSERT INTO account_credentials VALUES (?,?,?,?)
                ON CONFLICT(login) DO NOTHING
            """, (account_id, login, salt, encoded)).rowcount
            if not created:
                raise CredentialError(409, "Этот логин занят. Попробуй другой.")
            db.execute("INSERT OR IGNORE INTO account_profiles VALUES (?,?)", (account_id, nickname))
        db.execute("UPDATE invites SET revoked=1 WHERE account_id=? AND used_at IS NULL", (account_id,))

    def login(self, login, password):
        login = login.strip().lower()
        if not password.isprintable():
            return None
        with self._password_slot():
            with closing(self.access.connect()) as db:
                row = db.execute("""
                    SELECT c.account_id, c.salt, c.password_hash FROM account_credentials c
                    JOIN accounts a ON a.id=c.account_id WHERE c.login=? AND a.active=1
                """, (login,)).fetchone()
            salt = row[1] if row else self.dummy_salt
            candidate = password_hash(password, salt)
            if not row or not hmac.compare_digest(candidate, row[2]):
                return None
            with closing(self.access.connect()) as db, db:
                db.execute("BEGIN IMMEDIATE")
                valid = db.execute("""
                    SELECT 1 FROM account_credentials c JOIN accounts a ON a.id=c.account_id
                    WHERE c.account_id=? AND c.password_hash=? AND a.active=1
                """, (row[0], row[2])).fetchone()
                return self.access.open_session(db, row[0], int(time.time())) if valid else None
