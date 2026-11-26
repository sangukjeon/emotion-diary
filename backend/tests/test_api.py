"""권한 규칙 테스트 (가짜 Supabase 사용, 인터넷 필요 없음)."""
import os
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
os.environ.setdefault("SUPABASE_URL", "https://x.supabase.co")
os.environ.setdefault("SUPABASE_SERVICE_ROLE_KEY", "test-only")

from fastapi.testclient import TestClient  # noqa: E402

import db  # noqa: E402
import main  # noqa: E402
from tests.fake_supabase import FakeClient  # noqa: E402

LEX = Path(__file__).resolve().parent.parent / "data" / "SentiWord_info.json"
pytestmark = pytest.mark.skipif(not LEX.exists(), reason="감성사전이 없어요 (scripts/download_lexicon.py)")


@pytest.fixture()
def env(monkeypatch):
    fake = FakeClient()
    monkeypatch.setattr(db, "admin", lambda: fake)
    for mod in ("deps", "permissions", "routers.common", "routers.diaries", "routers.emotions",
                "routers.friends", "routers.groups", "routers.profiles", "routers.upload"):
        monkeypatch.setattr(sys.modules[mod], "admin", lambda: fake)
    with TestClient(main.app) as client:
        yield fake, client


def login(fake, client, name):
    import uuid

    uid = str(uuid.uuid4())
    fake.tokens[f"tok-{uid}"] = uid
    h = {"Authorization": f"Bearer tok-{uid}"}
    r = client.post("/api/profiles/me", json={"nickname": name}, headers=h)
    assert r.status_code == 201, r.text
    return uid, h


def befriend(client, a, b):
    r = client.post("/api/friends/request", json={"user_id": b[0]}, headers=a[1])
    fid = r.json()["id"]
    assert client.post(f"/api/friends/{fid}/accept", headers=b[1]).status_code == 200


def test_needs_login(env):
    _, client = env
    assert client.get("/api/diaries/").status_code == 401
    assert client.get("/api/diaries/", headers={"Authorization": "Bearer nope"}).status_code == 401


def test_nickname_tag(env):
    fake, client = env
    _, h = login(fake, client, "상욱")
    me = client.get("/api/profiles/me", headers=h).json()
    assert me["username"].startswith("상욱#") and len(me["username"]) == 7


def test_write_analyzes_at_once(env):
    fake, client = env
    _, h = login(fake, client, "a")
    r = client.post("/api/diaries/", json={"content": "시험 때문에 너무 불안하고 걱정돼"}, headers=h)
    assert r.status_code == 201
    assert r.json()["main_emotion"] == "불안"
    assert sum(r.json()["emotions"].values()) == 100


def test_private_diary_is_hidden_from_others(env):
    """예전 코드는 id만 알면 남의 비공개 일기를 읽을 수 있었다."""
    fake, client = env
    a = login(fake, client, "a")
    b = login(fake, client, "b")
    did = client.post("/api/diaries/", json={"content": "비밀 일기"}, headers=a[1]).json()["id"]
    assert client.get(f"/api/diaries/{did}", headers=b[1]).status_code == 404
    befriend(client, a, b)
    assert client.get(f"/api/diaries/{did}", headers=b[1]).status_code == 404  # 친구여도 비공개는 안 됨


def test_story_for_friends_only_and_expires(env):
    fake, client = env
    a, b, c = (login(fake, client, n) for n in ("a", "b", "c"))
    befriend(client, a, b)
    did = client.post("/api/diaries/", json={"content": "오늘 행복했다", "visibility": "friends"}, headers=a[1]).json()["id"]
    stories = client.get("/api/diaries/stories", headers=b[1]).json()
    assert [s["stories"][0]["id"] for s in stories if not s["is_me"]] == [did]
    assert client.get(f"/api/diaries/{did}", headers=c[1]).status_code == 404
    assert client.post(f"/api/diaries/{did}/view", headers=c[1]).status_code == 404
    assert client.post(f"/api/diaries/{did}/view", headers=b[1]).status_code == 204
    viewers = client.get(f"/api/diaries/{did}/viewers", headers=a[1]).json()
    assert viewers[0]["user"]["id"] == b[0]
    assert client.get(f"/api/diaries/{did}/viewers", headers=b[1]).status_code == 404
    # 24시간이 지나면 사라진다
    old = (datetime.now(timezone.utc) - timedelta(hours=25)).isoformat()
    for row in fake.db["diaries"]:
        row["created_at"] = old
    assert client.get("/api/diaries/stories", headers=b[1]).json() == []
    assert client.get(f"/api/diaries/{did}", headers=b[1]).status_code == 404


def test_groups_share_kick_and_admin_rules(env):
    fake, client = env
    a, b, c = (login(fake, client, n) for n in ("a", "b", "c"))
    befriend(client, a, b)
    gid = client.post("/api/groups/", json={"name": "동기"}, headers=a[1]).json()["id"]
    assert client.post(f"/api/groups/{gid}/invite", json={"user_id": c[0]}, headers=a[1]).status_code == 403  # 친구 아님
    assert client.post(f"/api/groups/{gid}/invite", json={"user_id": b[0]}, headers=a[1]).status_code == 201
    did = client.post("/api/diaries/", json={"content": "편안한 하루", "group_ids": [gid]}, headers=b[1]).json()["id"]
    feed = client.get(f"/api/groups/{gid}", headers=a[1]).json()["feed"]
    assert feed[0]["id"] == did and feed[0]["author"]["id"] == b[0]
    assert client.get(f"/api/diaries/{did}", headers=a[1]).status_code == 200
    assert client.get(f"/api/groups/{gid}", headers=c[1]).status_code == 403
    assert client.delete(f"/api/groups/{gid}", headers=b[1]).status_code == 403
    assert client.delete(f"/api/groups/{gid}/members/{b[0]}", headers=a[1]).status_code == 204
    assert client.get(f"/api/groups/{gid}", headers=a[1]).json()["feed"] == []  # 내보내면 일기도 내려감
    assert client.delete(f"/api/groups/{gid}", headers=a[1]).status_code == 204


def test_cannot_post_to_group_not_joined(env):
    fake, client = env
    a = login(fake, client, "a")
    b = login(fake, client, "b")
    gid = client.post("/api/groups/", json={"name": "a만"}, headers=a[1]).json()["id"]
    r = client.post("/api/diaries/", json={"content": "몰래", "group_ids": [gid]}, headers=b[1])
    assert r.status_code == 403


def test_bad_ids_and_filters_are_rejected(env):
    fake, client = env
    _, h = login(fake, client, "a")
    assert client.get("/api/diaries/not-a-uuid", headers=h).status_code == 422
    r = client.post("/api/friends/request", json={"user_id": "x,user_id.neq.0"}, headers=h)
    assert r.status_code == 422


def test_upload_checks_file_content(env):
    fake, client = env
    _, h = login(fake, client, "a")
    r = client.post("/api/upload/image", files={"file": ("a.png", b"<script>", "image/png")}, headers=h)
    assert r.status_code == 415
    png = b"\x89PNG\r\n\x1a\n" + b"0" * 20
    r = client.post("/api/upload/image", files={"file": ("a.png", png, "image/png")}, headers=h)
    assert r.status_code == 201 and r.json()["image_url"].endswith(".png")
    # 다른 곳의 그림 주소는 일기에 넣을 수 없다
    r = client.post("/api/diaries/", json={"content": "a", "image_url": "https://evil.example/x.png"}, headers=h)
    assert r.status_code == 422
