from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from db import admin
from deps import CurrentUser, get_current_user
from permissions import are_friends, require_group_admin, require_member
from routers.common import DIARY_COLS, Id, UuidStr, attach, profiles_map

router = APIRouter()


class GroupIn(BaseModel):
    name: str = Field(min_length=1, max_length=30)
    description: str | None = Field(default=None, max_length=200)


class InviteIn(BaseModel):
    user_id: UuidStr


@router.post("/", status_code=201)
def create_group(body: GroupIn, user: CurrentUser = Depends(get_current_user)):
    res = admin().table("groups").insert({
        "name": body.name.strip(),
        "description": (body.description or "").strip() or None,
        "created_by": user.id,
    }).execute()
    group = res.data[0]
    admin().table("group_members").insert({"group_id": group["id"], "user_id": user.id, "role": "admin"}).execute()
    group["my_role"] = "admin"
    group["member_count"] = 1
    return group


@router.get("/")
def my_groups(user: CurrentUser = Depends(get_current_user)):
    mine = admin().table("group_members").select("group_id, role").eq("user_id", user.id).execute()
    if not mine.data:
        return []
    roles = {m["group_id"]: m["role"] for m in mine.data}
    groups = admin().table("groups").select("id, name, description, created_at").in_("id", list(roles)).order("created_at", desc=True).execute()
    members = admin().table("group_members").select("group_id").in_("group_id", list(roles)).execute()
    count: dict[str, int] = {}
    for m in members.data:
        count[m["group_id"]] = count.get(m["group_id"], 0) + 1
    for g in groups.data:
        g["my_role"] = roles[g["id"]]
        g["member_count"] = count.get(g["id"], 0)
    return groups.data


@router.get("/{group_id}")
def group_detail(group_id: Id, user: CurrentUser = Depends(get_current_user)):
    role = require_member(group_id, user.id)
    group = admin().table("groups").select("id, name, description, created_by, created_at").eq("id", group_id).execute().data[0]
    members = admin().table("group_members").select("user_id, role").eq("group_id", group_id).execute().data
    people = profiles_map([m["user_id"] for m in members])
    links = admin().table("group_diaries").select("diary_id, posted_at").eq("group_id", group_id).order("posted_at", desc=True).limit(50).execute().data
    feed = []
    if links:
        rows = admin().table("diaries").select(DIARY_COLS).in_("id", [l["diary_id"] for l in links]).execute().data
        by_id = {d["id"]: d for d in attach(rows, with_author=True)}
        for l in links:
            d = by_id.get(l["diary_id"])
            if d:
                d["posted_at"] = l["posted_at"]
                feed.append(d)
    group["my_role"] = role
    group["members"] = [
        {"user": people.get(m["user_id"]), "role": m["role"], "is_me": m["user_id"] == user.id}
        for m in sorted(members, key=lambda m: m["role"] != "admin")
    ]
    group["feed"] = feed
    return group


@router.delete("/{group_id}", status_code=204)
def delete_group(group_id: Id, user: CurrentUser = Depends(get_current_user)):
    require_group_admin(group_id, user.id)
    admin().table("group_diaries").delete().eq("group_id", group_id).execute()
    admin().table("group_members").delete().eq("group_id", group_id).execute()
    admin().table("groups").delete().eq("id", group_id).execute()


@router.delete("/{group_id}/leave", status_code=204)
def leave_group(group_id: Id, user: CurrentUser = Depends(get_current_user)):
    role = require_member(group_id, user.id)
    if role == "admin":
        others = admin().table("group_members").select("user_id").eq("group_id", group_id).neq("user_id", user.id).execute().data
        if others:
            raise HTTPException(409, "관리자는 다른 멤버가 있으면 나갈 수 없어요. 그룹을 삭제하거나 멤버를 먼저 내보내 주세요")
        return delete_group(group_id, user)
    admin().table("group_members").delete().eq("group_id", group_id).eq("user_id", user.id).execute()
    _unshare_all(group_id, user.id)


@router.post("/{group_id}/invite", status_code=201)
def invite(group_id: Id, body: InviteIn, user: CurrentUser = Depends(get_current_user)):
    require_group_admin(group_id, user.id)
    if not are_friends(user.id, body.user_id):
        raise HTTPException(403, "친구만 초대할 수 있어요")
    exists = admin().table("group_members").select("user_id").eq("group_id", group_id).eq("user_id", body.user_id).execute()
    if exists.data:
        raise HTTPException(409, "이미 그룹 멤버예요")
    admin().table("group_members").insert({"group_id": group_id, "user_id": body.user_id, "role": "member"}).execute()
    return {"ok": True}


@router.delete("/{group_id}/members/{member_id}", status_code=204)
def kick(group_id: Id, member_id: Id, user: CurrentUser = Depends(get_current_user)):
    require_group_admin(group_id, user.id)
    if member_id == user.id:
        raise HTTPException(400, "나 자신은 내보낼 수 없어요")
    admin().table("group_members").delete().eq("group_id", group_id).eq("user_id", member_id).execute()
    _unshare_all(group_id, member_id)


def _unshare_all(group_id: str, user_id: str) -> None:
    """그룹을 떠난 사람의 일기는 그룹 피드에서도 내린다."""
    mine = admin().table("diaries").select("id").eq("user_id", user_id).execute().data
    if mine:
        admin().table("group_diaries").delete().eq("group_id", group_id).in_("diary_id", [d["id"] for d in mine]).execute()


@router.post("/{group_id}/diaries/{diary_id}", status_code=201)
def share(group_id: Id, diary_id: Id, user: CurrentUser = Depends(get_current_user)):
    require_member(group_id, user.id)
    own = admin().table("diaries").select("id").eq("id", diary_id).eq("user_id", user.id).execute()
    if not own.data:
        raise HTTPException(404, "내 일기만 공유할 수 있어요")
    admin().table("group_diaries").upsert({"group_id": group_id, "diary_id": diary_id}, on_conflict="group_id,diary_id").execute()
    return {"ok": True}


@router.delete("/{group_id}/diaries/{diary_id}", status_code=204)
def unshare(group_id: Id, diary_id: Id, user: CurrentUser = Depends(get_current_user)):
    role = require_member(group_id, user.id)
    own = admin().table("diaries").select("id").eq("id", diary_id).eq("user_id", user.id).execute()
    if not own.data and role != "admin":
        raise HTTPException(403, "내가 공유한 일기만 내릴 수 있어요")
    admin().table("group_diaries").delete().eq("group_id", group_id).eq("diary_id", diary_id).execute()
