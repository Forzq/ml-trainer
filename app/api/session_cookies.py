"""HTTP cookies shared by participant and administrator sessions."""

OPTIONS = {"secure": True, "httponly": True, "samesite": "strict"}


def set_session(response, access_cookie, refresh_cookie, tokens):
    response.set_cookie(access_cookie, tokens.access, max_age=tokens.access_seconds, **OPTIONS)
    response.set_cookie(refresh_cookie, tokens.refresh, max_age=tokens.refresh_seconds, **OPTIONS)
    return {"ok": True}


def clear_session(response, access_cookie, refresh_cookie):
    for name in (access_cookie, refresh_cookie):
        response.delete_cookie(name, **OPTIONS)
    return {"ok": True}
