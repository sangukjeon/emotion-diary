from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from analyzer import analyze_text
from config import SUPABASE_URL
from db import admin
from deps import CurrentUser, get_current_user
from permissions import can_read_diary, friend_ids, is_live_story, require_member, story_cutoff
from routers.common import Id, UuidStr, DIARY_COLS, attach, profiles_map, save_emotions

router = APIRouter()

Visibility = Literal["private", "friends"]


class DiaryIn(BaseModel):
    content: str = Field(min_length=1, max_length=5000)
    image_url: str | None = Field(default=None, max_length=500)
    visibility: Visibility = "private"
    group_ids: list[UuidStr] = Field(default_factory=list, max_length=10)


class DiaryPatch(BaseModel):
    content: str | None = Field(default=None, min_length=1, max_length=5000)
    visibility: Visibility | None = None


def _image_ok(url: str | None) -> str | None:
    if url and not url.startswith(f"{SUPABASE_URL}/storage/v1/object/public/"):
        raise HTTPException(422, "사진 주소가 올바르지 않아요")
    return url


def _get(diary_id: str) -> dict:
    res = admin().table("diaries").select(DIARY_COLS).eq("id", diary_id).execute()
    if not res.data:
        raise HTTPException(404, "일기를 찾을 수 없어요")
    return res.data[0]


def _own(diary_id: str, user_id: str) -> dict:
    diary = _get(diary_id)
    if diary["user_id"] != user_id:
        raise HTTPException(404, "일기를 찾을 수 없어요")
    return diary


@router.post("/", status_code=201)
def create_diary(body: DiaryIn, user: CurrentUser = Depends(get_current_user)):
    for gid in body.group_ids:
        require_member(gid, user.id)
    res = admin().table("diaries").insert({
        "user_id": user.id,
        "content": body.content.strip(),
        "image_url": _image_ok(body.image_url),
        "visibility": body.visibility,
    }).execute()
    diary = res.data[0]
    # 저장과 분석을 한 번에 (예전엔 화면이 분석을 따로 불러서 빠지는 경우가 있었다)
    result = analyze_text(diary["content"])
    save_emotions(diary["id"], result["scores"])
    if body.group_ids:
        admin().table("group_diaries").insert(
            [{"group_id": gid, "diary_id": diary["id"]} for gid in set(body.group_ids)]
        ).execute()
    diary = attach([diary])[0]
    diary["matched_words"] = result["matched_words"]
    return diary


@router.get("/")
def my_diaries(
    limit: int = Query(default=20, ge=1, le=50),
    before: str | None = None,
    user: CurrentUser = Depends(get_current_user),
):
    q = admin().table("diaries").select(DIARY_COLS).eq("user_id", user.id)
    if before:
        q = q.lt("created_at", before)
    res = q.order("created_at", desc=True).limit(limit).execute()
    return attach(res.data)


@router.get("/stories")
def stories(user: CurrentUser = Depends(get_current_user)):
    """친구와 나의 24시간 스토리. 사람별로 묶어서 준다."""
    people = friend_ids(user.id) + [user.id]
    res = (
        admin().table("diaries").select(DIARY_COLS)
        .in_("user_id", people).eq("visibility", "friends")
        .gte("created_at", story_cutoff())
        .order("created_at", desc=True).limit(100).execute()
    )
    diaries = attach(res.data)
    seen: set[str] = set()
    if diaries:
        views = (
            admin().table("story_views").select("diary_id")
            .eq("viewer_id", user.id).in_("diary_id", [d["id"] for d in diaries]).execute()
        )
        seen = {v["diary_id"] for v in views.data}
    profiles = profiles_map([d["user_id"] for d in diaries])
    groups: dict[str, dict] = {}
    for d in diaries:
        d["is_read"] = d["user_id"] == user.id or d["id"] in seen
        g = groups.setdefault(d["user_id"], {
            "user": profiles.get(d["user_id"]),
            "is_me": d["user_id"] == user.id,
            "stories": [],
        })
        g["stories"].append(d)
    out = list(groups.values())
    for g in out:
        g["stories"].reverse()  # 오래된 것부터 보여 주기
        g["has_unread"] = any(not s["is_read"] for s in g["stories"])
    out.sort(key=lambda g: (not g["is_me"], not g["has_unread"]))
    return out


@router.get("/{diary_id}")
def get_diary(diary_id: Id, user: CurrentUser = Depends(get_current_user)):
    diary = _get(diary_id)
    # 예전 코드는 id만 알면 남의 비공개 일기도 읽을 수 있었다
    if not can_read_diary(diary, user.id):
        raise HTTPException(404, "일기를 찾을 수 없어요")
    return attach([diary], with_author=True)[0]


@router.patch("/{diary_id}")
def update_diary(diary_id: Id, body: DiaryPatch, user: CurrentUser = Depends(get_current_user)):
    _own(diary_id, user.id)
    updates = body.model_dump(exclude_none=True)
    if not updates:
        raise HTTPException(400, "바꿀 내용이 없어요")
    if "content" in updates:
        updates["content"] = updates["content"].strip()
    res = admin().table("diaries").update(updates).eq("id", diary_id).eq("user_id", user.id).execute()
    diary = res.data[0]
    if "content" in updates:
        save_emotions(diary_id, analyze_text(diary["content"])["scores"])
    return attach([diary])[0]


@router.delete("/{diary_id}", status_code=204)
def delete_diary(diary_id: Id, user: CurrentUser = Depends(get_current_user)):
    _own(diary_id, user.id)
    for table in ("emotions", "story_views", "group_diaries"):
        admin().table(table).delete().eq("diary_id", diary_id).execute()
    admin().table("diaries").delete().eq("id", diary_id).eq("user_id", user.id).execute()


@router.post("/{diary_id}/view", status_code=204)
def mark_viewed(diary_id: Id, user: CurrentUser = Depends(get_current_user)):
    diary = _get(diary_id)
    if diary["user_id"] == user.id:
        return
    if not (is_live_story(diary) and can_read_diary(diary, user.id)):
        raise HTTPException(404, "스토리를 찾을 수 없어요")
    admin().table("story_views").upsert(
        {"diary_id": diary_id, "viewer_id": user.id}, on_conflict="diary_id,viewer_id"
    ).execute()


@router.get("/{diary_id}/viewers")
def viewers(diary_id: Id, user: CurrentUser = Depends(get_current_user)):
    """내 스토리를 본 친구 목록 (작성자만)."""
    _own(diary_id, user.id)
    res = admin().table("story_views").select("viewer_id, viewed_at").eq("diary_id", diary_id).order("viewed_at", desc=True).execute()
    people = profiles_map([v["viewer_id"] for v in res.data])
    return [{"user": people.get(v["viewer_id"]), "viewed_at": v["viewed_at"]} for v in res.data]
