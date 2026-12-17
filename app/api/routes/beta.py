"""Participant registration, sign-in and profile routes for the hosted beta."""
from fastapi import APIRouter, File, HTTPException, Request, Response, UploadFile
from pydantic import BaseModel, Field, SecretStr, ValidationError
from starlette.concurrency import run_in_threadpool

from app.api.session_cookies import clear_session, set_session
from app.beta.access import COOKIE, REFRESH_COOKIE, digest
from app.beta.credentials import CredentialError
from app.beta.profile_avatars import AVATAR_COUNT, MAX_AVATAR_BYTES, AvatarImageError, normalize_avatar_image
from app.beta.quotas import GLOBAL, account_subject

REGISTER = "/api/beta/register"
LOGIN = "/api/beta/login"
REFRESH = "/api/beta/refresh"
LOGOUT = "/api/beta/logout"
PUBLIC_POSTS = (LOGIN, REGISTER, REFRESH, LOGOUT)


class Credentials(BaseModel):
    login: str = Field(min_length=1, max_length=64)
    password: SecretStr = Field(min_length=1, max_length=256)


class Registration(Credentials):
    code: str = Field(min_length=1, max_length=128)


class ProfileName(BaseModel):
    name: str = Field(min_length=1, max_length=80)


class ProfileAvatar(BaseModel):
    avatar: int = Field(strict=True, ge=0, lt=AVATAR_COUNT)


class PasswordChange(BaseModel):
    current_password: SecretStr = Field(min_length=1, max_length=256)
    new_password: SecretStr = Field(min_length=1, max_length=256)


async def read_credentials(request, schema):
    # FastAPI's default validation response includes rejected input.
    try:
        return schema.model_validate_json(await request.body())
    except ValidationError:
        if schema is Registration:
            raise HTTPException(422, "Заполни код приглашения, логин и пароль.") from None
        if schema is PasswordChange:
            raise HTTPException(422, "Введи текущий и новый пароль.") from None
        raise HTTPException(422, "Введи логин и пароль.") from None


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
            tokens = await run_in_threadpool(
                access.credentials.register, body.code.strip(), body.login, body.password.get_secret_value(),
            )
        except CredentialError as error:
            raise HTTPException(error.status, str(error)) from None
        return set_session(response, COOKIE, REFRESH_COOKIE, tokens)

    @router.post(LOGIN)
    async def login(request: Request, response: Response):
        address = request.client.host if request.client else "unknown"
        await run_in_threadpool(guard_sign_in, address, request.cookies.get(COOKIE), "participant-login", 8, 120, 300)
        body = await read_credentials(request, Credentials)
        tokens = await run_in_threadpool(access.credentials.login, body.login, body.password.get_secret_value())
        if tokens is None:
            raise HTTPException(401, "Неверный логин или пароль.")
        return set_session(response, COOKIE, REFRESH_COOKIE, tokens)

    @router.post(REFRESH)
    def refresh(request: Request, response: Response):
        tokens = access.refresh(request.cookies.get(COOKIE), request.cookies.get(REFRESH_COOKIE))
        if tokens is None:
            raise HTTPException(401, "Войди в Mockroom.")
        return set_session(response, COOKIE, REFRESH_COOKIE, tokens)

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

    @router.put("/api/beta/profile/avatar")
    def avatar(body: ProfileAvatar, request: Request):
        if not access.avatars.select(request.state.owner, body.avatar):
            raise HTTPException(401, "Войди в свой аккаунт.")
        return {"avatar": body.avatar}

    @router.put("/api/beta/profile/avatar/image")
    async def upload_avatar(request: Request, image: UploadFile = File(...)):
        raw = await image.read(MAX_AVATAR_BYTES + 1)
        if len(raw) > MAX_AVATAR_BYTES:
            raise HTTPException(413, "Аватарка должна занимать не больше 8 МБ.")
        try:
            data = await run_in_threadpool(normalize_avatar_image, raw)
        except AvatarImageError as error:
            raise HTTPException(422, str(error)) from None
        if not await run_in_threadpool(access.avatars.save_image, request.state.owner, data):
            raise HTTPException(401, "Войди в свой аккаунт.")
        return {"ok": True}

    @router.get("/api/beta/profile/avatar/image")
    def avatar_image(request: Request):
        image = access.avatars.image_for(request.state.owner)
        if image is None:
            raise HTTPException(404, "Своей аватарки пока нет.")
        return Response(image, media_type="image/webp")

    @router.put("/api/beta/profile/password")
    async def change_password(request: Request, response: Response):
        await run_in_threadpool(
            access.quotas.consume, "participant-password", [(account_subject(request.state.owner), 8)], window=300,
            message="Слишком много попыток. Попробуй позже.",
        )
        body = await read_credentials(request, PasswordChange)
        try:
            tokens = await run_in_threadpool(
                access.credentials.change_password, request.cookies[COOKIE],
                body.current_password.get_secret_value(), body.new_password.get_secret_value(),
            )
        except CredentialError as error:
            raise HTTPException(error.status, str(error)) from None
        return set_session(response, COOKIE, REFRESH_COOKIE, tokens)

    @router.get("/api/beta/quota")
    def quota(request: Request):
        return access.quotas.account_quota(
            request.state.owner, settings.beta_identity_daily_limit, settings.beta_total_daily_limit,
        )

    @router.post(LOGOUT)
    def logout(request: Request, response: Response):
        access.logout(request.cookies.get(COOKIE), request.cookies.get(REFRESH_COOKIE))
        return clear_session(response, COOKIE, REFRESH_COOKIE)

    return router
