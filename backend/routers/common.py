"""라우터들이 함께 쓰는 조회 도우미 (FK join 대신 따로 조회해서 붙인다)."""
from db import admin

DIARY_COLS = "id, user_id, content, image_url, visibility, created_at"


def profiles_map(user_ids: list[str]) -> dict[str, dict]:
    ids = list({u for u in user_ids if u})
    if not ids:
        return {}
    res = admin().table("profiles").select("id, username, avatar_url").in_("id", ids).execute()
    return {p["id"]: p for p in res.data}


def emotions_map(diary_ids: list[str]) -> dict[str, dict[str, int]]:
    if not diary_ids:
        return {}
    res = admin().table("emotions").select("diary_id, label, score").in_("diary_id", diary_ids).execute()
    out: dict[str, dict[str, int]] = {}
    for row in res.data:
        out.setdefault(row["diary_id"], {})[row["label"]] = row["score"]
    return out


def attach(diaries: list[dict], with_author: bool = False) -> list[dict]:
    emo = emotions_map([d["id"] for d in diaries])
    people = profiles_map([d["user_id"] for d in diaries]) if with_author else {}
    for d in diaries:
        scores = emo.get(d["id"], {})
        d["emotions"] = scores
        d["main_emotion"] = max(scores, key=scores.get) if scores else None
        if with_author:
            d["author"] = people.get(d["user_id"])
    return diaries


def save_emotions(diary_id: str, scores: dict[str, int]) -> None:
    admin().table("emotions").delete().eq("diary_id", diary_id).execute()
    admin().table("emotions").insert(
        [{"diary_id": diary_id, "label": label, "score": score} for label, score in scores.items()]
    ).execute()


# id 칸은 uuid 모양만 받는다 (필터 글에 이상한 글자가 끼거나 DB 오류 500이 나지 않게)
from typing import Annotated  # noqa: E402

from fastapi import Path  # noqa: E402
from pydantic import StringConstraints  # noqa: E402

UUID_PATTERN = r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$"
Id = Annotated[str, Path(pattern=UUID_PATTERN)]
UuidStr = Annotated[str, StringConstraints(pattern=UUID_PATTERN)]
