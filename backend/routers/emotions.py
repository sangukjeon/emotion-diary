from collections import defaultdict
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException

from analyzer import EMOTIONS, analyze_text
from config import TIMEZONE
from db import admin
from deps import CurrentUser, get_current_user
from routers.common import Id, emotions_map, save_emotions

router = APIRouter()
KST = ZoneInfo(TIMEZONE)


def _local_day(iso: str) -> str:
    return datetime.fromisoformat(iso.replace("Z", "+00:00")).astimezone(KST).date().isoformat()


@router.post("/{diary_id}/analyze")
def reanalyze(diary_id: Id, user: CurrentUser = Depends(get_current_user)):
    res = admin().table("diaries").select("id, user_id, content").eq("id", diary_id).execute()
    if not res.data or res.data[0]["user_id"] != user.id:
        raise HTTPException(404, "일기를 찾을 수 없어요")
    result = analyze_text(res.data[0]["content"])
    save_emotions(diary_id, result["scores"])
    return result


@router.get("/stats/weekly")
def weekly(user: CurrentUser = Depends(get_current_user)):
    """최근 7일(한국 날짜 기준) 하루 평균 감정 점수. 일기가 없는 날은 null."""
    today = datetime.now(KST).date()
    days = [(today - timedelta(days=i)).isoformat() for i in range(6, -1, -1)]
    since = datetime.combine(today - timedelta(days=6), datetime.min.time(), KST).isoformat()
    res = (
        admin().table("diaries").select("id, created_at")
        .eq("user_id", user.id).gte("created_at", since).execute()
    )
    emo = emotions_map([d["id"] for d in res.data])
    sums: dict[str, dict[str, float]] = defaultdict(lambda: defaultdict(float))
    counts: dict[str, int] = defaultdict(int)
    for d in res.data:
        day = _local_day(d["created_at"])
        if d["id"] not in emo:
            continue
        counts[day] += 1
        for label, score in emo[d["id"]].items():
            sums[day][label] += score
    weekly = {
        day: ({e: round(sums[day][e] / counts[day]) for e in EMOTIONS} if counts[day] else None)
        for day in days
    }
    return {"days": days, "weekly": weekly, "diary_count": sum(counts.values())}


@router.get("/stats/distribution")
def distribution(user: CurrentUser = Depends(get_current_user)):
    """지금까지 쓴 일기의 대표 감정 비율."""
    res = admin().table("diaries").select("id").eq("user_id", user.id).execute()
    emo = emotions_map([d["id"] for d in res.data])
    counts = {e: 0 for e in EMOTIONS}
    for scores in emo.values():
        if scores:
            counts[max(scores, key=scores.get)] += 1
    total = sum(counts.values())
    return {
        "counts": counts,
        "percent": {e: (round(c * 100 / total) if total else 0) for e, c in counts.items()},
        "total": total,
    }
