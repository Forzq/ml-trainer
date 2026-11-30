"""Participant registration, sign-in and profile routes for the hosted beta."""
from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, Field, SecretStr, ValidationError
from starlette.concurrency import run_in_threadpool

from app.beta.access import COOKIE, SESSION_SECONDS, digest
from app.beta.credentials import CredentialError
from app.beta.quotas import GLOBAL

REGISTER = "/api/beta/register"
LOGIN = "/api/beta/login"


class Credentials(BaseModel):
    login: str = Field(min_length=1, max_length=64)
    password: SecretStr = Field(min_length=1, max_length=256)


class Registration(Credentials):
    code: str = Field(min_length=1, max_length=128)


class ProfileName(BaseModel):
    name: str = Field(min_length=1, max_length=80)


async def read_credentials(request, schema):
    # FastAPI's default validation response includes rejected input.
    try:
        return schema.model_validate_json(await request.body())
    except ValidationError:
        if schema is Registration:
            raise HTTPException(422, "Заполни код приглашения, логин и пароль.") from None
        raise HTTPException(422, "Введи логин и пароль.") from None


def set_session(response, token):
    response.set_cookie(COOKIE, token, max_age=SESSION_SECONDS, secure=True, httponly=True, samesite="strict")
    return {"ok": True}


def create_router(access, settings):
    router = APIRouter()

    def guard_sign_in(address, token, scope, limit, global_limit, window):
        if access.authenticate(token):
            raise HTTPException(409, "Сначала выйди из текущего профиля.")
        access.quotas.consume(
            scope, [("ip:" + digest(address), limit), (GLOBAL, global_limit)], window=window,
            message="Слишком много попыток. Попробуй позже.",
        )

    @router.post(REGISTER)
    async def register(request: Request, response: Response):
        address = request.client.host if request.client else "unknown"
        await run_in_threadpool(guard_sign_in, address, request.cookies.get(COOKIE), "invite", 10, 120, 60)
        body = await read_credentials(request, Registration)
        try:
            token = await run_in_threadpool(
                access.credentials.register, body.code.strip(), body.login, body.password.get_secret_value(),
            )
        except CredentialError as error:
            raise HTTPException(error.status, str(error)) from None
        return set_session(response, token)

    @router.post(LOGIN)
    async def login(request: Request, response: Response):
        address = request.client.host if request.client else "unknown"
        await run_in_threadpool(guard_sign_in, address, request.cookies.get(COOKIE), "participant-login", 8, 120, 300)
        body = await read_credentials(request, Credentials)
        token = await run_in_threadpool(access.credentials.login, body.login, body.password.get_secret_value())
        if token is None:
            raise HTTPException(401, "Неверный логин или пароль.")
        return set_session(response, token)

    @router.put("/api/beta/credentials")
    async def upgrade(request: Request):
        body = await read_credentials(request, Credentials)
        try:
            await run_in_threadpool(
                access.credentials.upgrade, request.cookies[COOKIE], body.login, body.password.get_secret_value(),
            )
        except CredentialError as error:
            raise HTTPException(error.status, str(error)) from None
        return {"ok": True}

    @router.put("/api/beta/profile")
    def profile(body: ProfileName, request: Request):
        name = " ".join(body.name.split())
        if not name or not name.isprintable():
            raise HTTPException(422, "Введи имя.")
        if not access.save_display_name(request.state.owner, name):
            raise HTTPException(401, "Войди по приглашению.")
        return {"name": name}

    @router.get("/api/beta/quota")
    def quota(request: Request):
        return access.quotas.account_quota(
            request.state.owner, settings.beta_identity_daily_limit, settings.beta_total_daily_limit,
        )

    @router.post("/api/beta/logout")
    def logout(request: Request, response: Response):
        access.logout(request.cookies[COOKIE])
        response.delete_cookie(COOKIE, secure=True, httponly=True, samesite="strict")
        return {"ok": True}

    return router
