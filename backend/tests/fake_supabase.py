"""테스트용 가짜 Supabase (메모리 안 표). 이 프로젝트가 쓰는 쿼리 모양만 흉내 낸다."""
import re
import uuid
from datetime import datetime, timezone
from types import SimpleNamespace

DEFAULTS = {
    "diaries": lambda: {"created_at": datetime.now(timezone.utc).isoformat(), "image_url": None},
    "friendships": lambda: {"created_at": datetime.now(timezone.utc).isoformat()},
    "groups": lambda: {"created_at": datetime.now(timezone.utc).isoformat()},
    "profiles": lambda: {"created_at": datetime.now(timezone.utc).isoformat(), "avatar_url": None},
    "story_views": lambda: {"viewed_at": datetime.now(timezone.utc).isoformat()},
    "group_diaries": lambda: {"posted_at": datetime.now(timezone.utc).isoformat()},
}
HAS_ID = {"diaries", "friendships", "groups", "emotions"}


def _cond(expr: str):
    expr = expr.strip()
    m = re.fullmatch(r"and\((.*)\)", expr)
    if m:
        parts = [_cond(p) for p in m.group(1).split(",")]
        return lambda r: all(p(r) for p in parts)
    col, op, val = expr.split(".", 2)
    assert op == "eq", op
    return lambda r: str(r.get(col)) == val


def _split_top(s: str) -> list[str]:
    out, depth, cur = [], 0, ""
    for ch in s:
        if ch == "," and depth == 0:
            out.append(cur); cur = ""; continue
        depth += ch == "("; depth -= ch == ")"
        cur += ch
    out.append(cur)
    return out


class Query:
    def __init__(self, db, table):
        self.db, self.table = db, table
        self.filters, self.mode, self.payload = [], "select", None
        self._order, self._limit = None, None

    # 고르기
    def select(self, *_a, **_k): self.mode = "select"; return self
    def eq(self, c, v): self.filters.append(lambda r: str(r.get(c)) == str(v)); return self
    def neq(self, c, v): self.filters.append(lambda r: str(r.get(c)) != str(v)); return self
    def in_(self, c, vs): s = {str(v) for v in vs}; self.filters.append(lambda r: str(r.get(c)) in s); return self
    def gte(self, c, v): self.filters.append(lambda r: r.get(c) >= v); return self
    def lt(self, c, v): self.filters.append(lambda r: r.get(c) < v); return self
    def like(self, c, pat):
        rx = re.compile("^" + re.escape(pat).replace("%", ".*") + "$")
        self.filters.append(lambda r: bool(rx.match(str(r.get(c))))); return self
    def or_(self, expr):
        conds = [_cond(p) for p in _split_top(expr)]
        self.filters.append(lambda r: any(c(r) for c in conds)); return self
    def order(self, c, desc=False): self._order = (c, desc); return self
    def limit(self, n): self._limit = n; return self

    # 바꾸기
    def insert(self, rows): self.mode, self.payload = "insert", rows; return self
    def upsert(self, row, on_conflict=""): self.mode, self.payload, self.key = "upsert", row, on_conflict.split(","); return self
    def update(self, vals): self.mode, self.payload = "update", vals; return self
    def delete(self): self.mode = "delete"; return self

    def _match(self):
        return [r for r in self.db[self.table] if all(f(r) for f in self.filters)]

    def execute(self):
        rows = self.db.setdefault(self.table, [])
        if self.mode == "insert":
            new = self.payload if isinstance(self.payload, list) else [self.payload]
            made = []
            for r in new:
                row = {**DEFAULTS.get(self.table, dict)(), **r}
                if self.table in HAS_ID:
                    row.setdefault("id", str(uuid.uuid4()))
                rows.append(row); made.append(dict(row))
            return SimpleNamespace(data=made)
        if self.mode == "upsert":
            for r in rows:
                if all(str(r.get(k)) == str(self.payload.get(k)) for k in self.key):
                    r.update(self.payload); return SimpleNamespace(data=[dict(r)])
            rows.append({**DEFAULTS.get(self.table, dict)(), **self.payload})
            return SimpleNamespace(data=[dict(rows[-1])])
        hit = self._match()
        if self.mode == "update":
            for r in hit: r.update(self.payload)
            return SimpleNamespace(data=[dict(r) for r in hit])
        if self.mode == "delete":
            self.db[self.table] = [r for r in rows if r not in hit]
            return SimpleNamespace(data=hit)
        if self._order:
            c, d = self._order
            hit = sorted(hit, key=lambda r: r.get(c) or "", reverse=d)
        if self._limit:
            hit = hit[: self._limit]
        return SimpleNamespace(data=[dict(r) for r in hit])


class FakeAuth:
    def __init__(self, tokens): self.tokens = tokens

    def get_user(self, token):
        if token not in self.tokens:
            raise RuntimeError("bad token")
        return SimpleNamespace(user=SimpleNamespace(id=self.tokens[token], email=None))


class FakeBucket:
    def __init__(self, store): self.store = store
    def upload(self, path, data, opts): self.store[path] = data
    def get_public_url(self, path): return f"https://x.supabase.co/storage/v1/object/public/diary-images/{path}"


class FakeClient:
    def __init__(self):
        self.db: dict[str, list] = {}
        self.tokens: dict[str, str] = {}
        self.files: dict[str, bytes] = {}
        self.auth = FakeAuth(self.tokens)
        self.storage = SimpleNamespace(from_=lambda _b: FakeBucket(self.files))

    def table(self, name):
        self.db.setdefault(name, [])
        return Query(self.db, name)
