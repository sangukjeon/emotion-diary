"""로그인 확인. 화면이 보낸 Supabase 토큰을 Supabase에 물어 사용자 id를 얻는다.

예전에는 main.py에 있어서 라우터가 main을 다시 불러오는 순환 import가 생겼다.
"""
from dataclasses import dataclass

from fastapi import Header, HTTPException, status

from db import admin


@dataclass
class CurrentUser:
    id: str
    email: str | None


def get_current_user(authorization: str | None = Header(default=None)) -> CurrentUser:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "로그인이 필요해요")
    token = authorization.split(" ", 1)[1].strip()
    if not token:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "로그인이 필요해요")
    try:
        res = admin().auth.get_user(token)
    except Exception:
        # 자세한 오류 내용은 화면에 보내지 않는다
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "로그인이 만료됐어요. 다시 로그인해 주세요")
    user = getattr(res, "user", None)
    if not user:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "로그인이 만료됐어요. 다시 로그인해 주세요")
    return CurrentUser(id=str(user.id), email=getattr(user, "email", None))
