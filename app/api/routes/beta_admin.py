"""Browser administration for the hosted beta."""
from typing import Literal

from fastapi import APIRouter, HTTPException, Path, Request, Response
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field, SecretStr, ValidationError
from starlette.concurrency import run_in_threadpool

from app.api.session_cookies import clear_session, set_session
from app.beta.access import digest
from app.beta.admin_access import ADMIN_COOKIE, ADMIN_REFRESH_COOKIE
from app.beta.quotas import DEFAULT_ACCOUNT, GLOBAL, account_subject
from app.core.build_info import current_build
from app.core.config import ROOT
from app.integrations.openrouter import current_key_budget

ADMIN_LOGIN = "/api/admin/login"
ADMIN_REFRESH = "/api/admin/refresh"
ADMIN_LOGOUT = "/api/admin/logout"
ADMIN_PUBLIC_POSTS = (ADMIN_LOGIN, ADMIN_REFRESH, ADMIN_LOGOUT)
ADMIN_CSP = ("default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; "
             "connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'")


class Credentials(BaseModel):
    login: str = Field(min_length=1, max_length=64)
    password: SecretStr = Field(min_length=1, max_length=256)


class DailyLimit(BaseModel):
    target: Literal["global", "default", "account"]
    account_id: str | None = Field(default=None, pattern=r"^[a-f0-9]{32}$")
    maximum: int | None = Field(ge=0, le=2**63 - 1)


class UnlimitedQuota(BaseModel):
    enabled: bool = Field(strict=True)


class AccountNote(BaseModel):
    text: str = Field(min_length=1, max_length=2000)


class NewInvitation(BaseModel):
    label: str = Field(min_length=1, max_length=80)
    hours: int = Field(default=72, ge=1, le=720)


class SharedInvitation(BaseModel):
    capacity: int = Field(strict=True, ge=1, le=2**53 - 1)
    hours: int = Field(default=72, ge=1, le=720)


def usage_status(access, settings):
    used, maximum, default, reset, accounts = access.quotas.provider_usage(
        settings.beta_identity_daily_limit, settings.beta_total_daily_limit,
    )
    names = access.display_names()
    logins = access.credentials.logins()
    notes = access.account_notes()
    registrations = access.registration_times()
    remaining = max(0, maximum - used)
    return {
        "build": current_build(),
        "global": {"used": used, "limit": maximum, "remaining": remaining},
        "default_limit": default,
        "reset_at": reset,
        "accounts": [
            {"id": account.id, "label": account.label, "display_name": names.get(account.id),
             "login": logins.get(account.id), "registered_at": registrations.get(account.id),
             "active": account.active, "used": account.used, "limit": account.limit,
             "custom": account.custom, "unlimited": account.unlimited, "outside_quota": account.outside_quota,
             "notes": notes.get(account.id, []),
             "remaining": (None if account.unlimited else min(max(0, account.limit - account.used), remaining))
             if account.active else 0}
            for account in accounts
        ],
    }


def create_router(access, administrator, settings):
    router = APIRouter()

    @router.get("/admin")
    def admin_page():
        return FileResponse(ROOT / "web" / "admin.html", headers={"Content-Security-Policy": ADMIN_CSP})

    @router.post(ADMIN_LOGIN)
    async def login(request: Request, response: Response):
        address = request.client.host if request.client else "unknown"
        await run_in_threadpool(
            access.quotas.consume, "admin-login", [("ip:" + digest(address), 8)], window=300,
            message="Слишком много попыток входа. Попробуй через несколько минут.",
        )
        try:
            body = Credentials.model_validate_json(await request.body())
        except ValidationError:
            raise HTTPException(422, "Введи логин и пароль.") from None
        tokens = await run_in_threadpool(administrator.login, body.login, body.password.get_secret_value())
        if tokens is None:
            raise HTTPException(401, "Неверный логин или пароль.")
        return set_session(response, ADMIN_COOKIE, ADMIN_REFRESH_COOKIE, tokens)

    @router.post(ADMIN_REFRESH)
    def refresh(request: Request, response: Response):
        tokens = administrator.refresh(request.cookies.get(ADMIN_COOKIE), request.cookies.get(ADMIN_REFRESH_COOKIE))
        if tokens is None:
            raise HTTPException(401, "Войди как администратор.")
        return set_session(response, ADMIN_COOKIE, ADMIN_REFRESH_COOKIE, tokens)

    @router.post(ADMIN_LOGOUT)
    def logout(request: Request, response: Response):
        administrator.logout(request.cookies.get(ADMIN_COOKIE), request.cookies.get(ADMIN_REFRESH_COOKIE))
        return clear_session(response, ADMIN_COOKIE, ADMIN_REFRESH_COOKIE)

    @router.get("/api/admin/usage")
    def usage():
        return usage_status(access, settings)

    @router.put("/api/admin/limits")
    def set_limit(body: DailyLimit):
        if body.target == "account":
            if not body.account_id:
                raise HTTPException(422, "Выбери участника.")
            subject = account_subject(body.account_id)
        else:
            subject = GLOBAL if body.target == "global" else DEFAULT_ACCOUNT
        try:
            access.quotas.set_provider_limit(subject, body.maximum)
        except ValueError:
            raise HTTPException(404, "Участник не найден.") from None
        return usage_status(access, settings)

    @router.post("/api/admin/accounts/{account_id}/reset-usage")
    def reset_usage(account_id: str = Path(pattern=r"^[a-f0-9]{32}$")):
        if not access.quotas.reset_account_usage(account_id):
            raise HTTPException(404, "Участник не найден.")
        return usage_status(access, settings)

    @router.put("/api/admin/accounts/{account_id}/unlimited")
    def set_unlimited(body: UnlimitedQuota, account_id: str = Path(pattern=r"^[a-f0-9]{32}$")):
        if not access.quotas.set_unlimited(account_id, body.enabled):
            raise HTTPException(404, "Участник не найден.")
        return usage_status(access, settings)

    @router.post("/api/admin/accounts/{account_id}/notes", status_code=201)
    def add_note(body: AccountNote, account_id: str = Path(pattern=r"^[a-f0-9]{32}$")):
        text = body.text.strip()
        if not text:
            raise HTTPException(422, "Введи заметку.")
        if not access.add_account_note(account_id, text):
            raise HTTPException(404, "Участник не найден.")
        return usage_status(access, settings)

    @router.post("/api/admin/invites", status_code=201)
    def create_invite(body: NewInvitation):
        label = " ".join(body.label.split())
        if not label or not label.isprintable():
            raise HTTPException(422, "Введи имя или метку участника.")
        account_id, _, code = access.issue(label, body.hours * 3600)
        return {"account_id": account_id, "code": code}

    @router.post("/api/admin/shared-invites", status_code=201)
    def create_shared_invite(body: SharedInvitation):
        invite_id, code = access.issue_shared(body.capacity, body.hours * 3600)
        return {"invite_id": invite_id, "capacity": body.capacity, "code": code}

    @router.get("/api/admin/openrouter")
    def openrouter_budget():
        return current_key_budget(settings)

    return router
