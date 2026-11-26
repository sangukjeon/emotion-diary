"""누가 어떤 일기를 볼 수 있는지 한곳에서 정한다."""
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException

from config import STORY_HOURS
from db import admin


def friend_ids(user_id: str) -> list[str]:
    res = (
        admin().table("friendships").select("user_id, friend_id")
        .or_(f"user_id.eq.{user_id},friend_id.eq.{user_id}")
        .eq("status", "accepted").execute()
    )
    return [r["friend_id"] if r["user_id"] == user_id else r["user_id"] for r in res.data]


def are_friends(a: str, b: str) -> bool:
    return b in friend_ids(a)


def group_role(group_id: str, user_id: str) -> str | None:
    res = (
        admin().table("group_members").select("role")
        .eq("group_id", group_id).eq("user_id", user_id).execute()
    )
    return res.data[0]["role"] if res.data else None


def require_member(group_id: str, user_id: str) -> str:
    role = group_role(group_id, user_id)
    if not role:
        raise HTTPException(403, "그룹 멤버가 아니에요")
    return role


def require_group_admin(group_id: str, user_id: str) -> None:
    if require_member(group_id, user_id) != "admin":
        raise HTTPException(403, "그룹 관리자만 할 수 있어요")


def story_cutoff() -> str:
    return (datetime.now(timezone.utc) - timedelta(hours=STORY_HOURS)).isoformat()


def is_live_story(diary: dict) -> bool:
    if diary.get("visibility") != "friends":
        return False
    created = datetime.fromisoformat(diary["created_at"].replace("Z", "+00:00"))
    return created >= datetime.now(timezone.utc) - timedelta(hours=STORY_HOURS)


def shared_with_my_groups(diary_id: str, user_id: str) -> bool:
    mine = admin().table("group_members").select("group_id").eq("user_id", user_id).execute()
    group_ids = [m["group_id"] for m in mine.data]
    if not group_ids:
        return False
    res = (
        admin().table("group_diaries").select("group_id")
        .eq("diary_id", diary_id).in_("group_id", group_ids).execute()
    )
    return bool(res.data)


def can_read_diary(diary: dict, user_id: str) -> bool:
    """내 일기 / 친구의 24시간 스토리 / 내가 속한 그룹에 공유된 일기만 볼 수 있다."""
    if diary["user_id"] == user_id:
        return True
    if is_live_story(diary) and are_friends(user_id, diary["user_id"]):
        return True
    return shared_with_my_groups(diary["id"], user_id)
