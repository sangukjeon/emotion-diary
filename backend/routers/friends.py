from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from db import admin
from deps import CurrentUser, get_current_user
from routers.common import Id, UuidStr, profiles_map

router = APIRouter()


class FriendRequest(BaseModel):
    user_id: UuidStr


def _pair(a: str, b: str) -> list[dict]:
    return (
        admin().table("friendships").select("id, user_id, friend_id, status")
        .or_(f"and(user_id.eq.{a},friend_id.eq.{b}),and(user_id.eq.{b},friend_id.eq.{a})")
        .execute().data
    )


def _mine(friendship_id: str, user_id: str) -> dict:
    res = admin().table("friendships").select("id, user_id, friend_id, status").eq("id", friendship_id).execute()
    if not res.data or user_id not in (res.data[0]["user_id"], res.data[0]["friend_id"]):
        raise HTTPException(404, "친구 요청을 찾을 수 없어요")
    return res.data[0]


@router.get("/")
def list_friends(user: CurrentUser = Depends(get_current_user)):
    res = (
        admin().table("friendships").select("id, user_id, friend_id, created_at")
        .or_(f"user_id.eq.{user.id},friend_id.eq.{user.id}").eq("status", "accepted").execute()
    )
    peer = {r["id"]: (r["friend_id"] if r["user_id"] == user.id else r["user_id"]) for r in res.data}
    people = profiles_map(list(peer.values()))
    return [{"id": fid, "friend": people.get(pid)} for fid, pid in peer.items() if people.get(pid)]


@router.get("/requests")
def requests(user: CurrentUser = Depends(get_current_user)):
    """받은 요청과 보낸 요청."""
    res = (
        admin().table("friendships").select("id, user_id, friend_id, created_at")
        .or_(f"user_id.eq.{user.id},friend_id.eq.{user.id}").eq("status", "pending").execute()
    )
    people = profiles_map([r["user_id"] for r in res.data] + [r["friend_id"] for r in res.data])
    received = [{"id": r["id"], "from": people.get(r["user_id"])} for r in res.data if r["friend_id"] == user.id]
    sent = [{"id": r["id"], "to": people.get(r["friend_id"])} for r in res.data if r["user_id"] == user.id]
    return {"received": received, "sent": sent}


@router.post("/request", status_code=201)
def send_request(body: FriendRequest, user: CurrentUser = Depends(get_current_user)):
    if body.user_id == user.id:
        raise HTTPException(400, "나 자신에게는 요청할 수 없어요")
    target = admin().table("profiles").select("id").eq("id", body.user_id).execute()
    if not target.data:
        raise HTTPException(404, "사용자를 찾을 수 없어요")
    existing = _pair(user.id, body.user_id)
    if existing:
        row = existing[0]
        if row["status"] == "accepted":
            raise HTTPException(409, "이미 친구예요")
        if row["friend_id"] == user.id:
            # 상대가 먼저 보낸 요청이 있으면 바로 친구가 된다
            admin().table("friendships").update({"status": "accepted"}).eq("id", row["id"]).execute()
            return {"id": row["id"], "status": "accepted"}
        raise HTTPException(409, "이미 요청을 보냈어요")
    res = admin().table("friendships").insert(
        {"user_id": user.id, "friend_id": body.user_id, "status": "pending"}
    ).execute()
    return {"id": res.data[0]["id"], "status": "pending"}


@router.post("/{friendship_id}/accept")
def accept(friendship_id: Id, user: CurrentUser = Depends(get_current_user)):
    row = _mine(friendship_id, user.id)
    if row["friend_id"] != user.id or row["status"] != "pending":
        raise HTTPException(404, "친구 요청을 찾을 수 없어요")
    admin().table("friendships").update({"status": "accepted"}).eq("id", friendship_id).execute()
    return {"id": friendship_id, "status": "accepted"}


@router.delete("/{friendship_id}", status_code=204)
def remove(friendship_id: Id, user: CurrentUser = Depends(get_current_user)):
    """요청 거절·취소, 친구 끊기 모두 이것으로."""
    _mine(friendship_id, user.id)
    admin().table("friendships").delete().eq("id", friendship_id).execute()
