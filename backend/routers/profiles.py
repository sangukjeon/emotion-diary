import random
import re

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from db import admin
from deps import CurrentUser, get_current_user

router = APIRouter()

NICK_RE = re.compile(r"^[가-힣A-Za-z0-9_]{1,12}$")
FULL_RE = re.compile(r"^[가-힣A-Za-z0-9_]{1,12}#\d{4}$")


class NicknameIn(BaseModel):
    nickname: str = Field(min_length=1, max_length=12)


class ProfilePatch(BaseModel):
    nickname: str | None = Field(default=None, min_length=1, max_length=12)
    avatar_url: str | None = Field(default=None, max_length=500)


def _check_nick(nick: str) -> str:
    nick = nick.strip()
    if not NICK_RE.match(nick):
        raise HTTPException(422, "닉네임은 한글·영문·숫자·밑줄로 12자까지 쓸 수 있어요")
    return nick


def _with_free_tag(nick: str) -> str:
    """닉네임#1234 — 같은 닉네임이 있어도 겹치지 않는 태그를 고른다."""
    taken = admin().table("profiles").select("username").like("username", f"{nick}#%").execute()
    used = {row["username"] for row in taken.data}
    for _ in range(50):
        candidate = f"{nick}#{random.randint(1000, 9999)}"
        if candidate not in used:
            return candidate
    raise HTTPException(409, "이 닉네임은 사용자가 너무 많아요. 다른 닉네임을 골라 주세요")


def _avatar_ok(url: str | None) -> str | None:
    from config import SUPABASE_URL

    if url and not url.startswith(f"{SUPABASE_URL}/storage/v1/object/public/"):
        raise HTTPException(422, "프로필 사진 주소가 올바르지 않아요")
    return url


@router.get("/me")
def get_me(user: CurrentUser = Depends(get_current_user)):
    res = admin().table("profiles").select("id, username, avatar_url, created_at").eq("id", user.id).execute()
    if not res.data:
        raise HTTPException(404, "닉네임을 먼저 정해 주세요")
    return res.data[0]


@router.post("/me", status_code=201)
def create_me(body: NicknameIn, user: CurrentUser = Depends(get_current_user)):
    nick = _check_nick(body.nickname)
    existing = admin().table("profiles").select("id").eq("id", user.id).execute()
    if existing.data:
        raise HTTPException(409, "이미 닉네임을 정했어요")
    res = admin().table("profiles").insert({"id": user.id, "username": _with_free_tag(nick)}).execute()
    return res.data[0]


@router.patch("/me")
def update_me(body: ProfilePatch, user: CurrentUser = Depends(get_current_user)):
    updates: dict = {}
    if body.nickname is not None:
        updates["username"] = _with_free_tag(_check_nick(body.nickname))
    if body.avatar_url is not None:
        updates["avatar_url"] = _avatar_ok(body.avatar_url)
    if not updates:
        raise HTTPException(400, "바꿀 내용이 없어요")
    res = admin().table("profiles").update(updates).eq("id", user.id).execute()
    if not res.data:
        raise HTTPException(404, "닉네임을 먼저 정해 주세요")
    return res.data[0]


@router.get("/search")
def search(username: str = Query(min_length=6, max_length=20), user: CurrentUser = Depends(get_current_user)):
    """닉네임#1234 전체가 맞아야 찾는다 (다른 사람 목록을 훑어볼 수 없게)."""
    username = username.strip()
    if not FULL_RE.match(username):
        raise HTTPException(422, "닉네임#1234 모양으로 입력해 주세요")
    res = admin().table("profiles").select("id, username, avatar_url").eq("username", username).execute()
    if not res.data or res.data[0]["id"] == user.id:
        raise HTTPException(404, "사용자를 찾을 수 없어요")
    return res.data[0]
