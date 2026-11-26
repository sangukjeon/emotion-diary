"""Supabase 서버용 클라이언트.

service_role 키는 RLS를 건너뛰므로 **서버에서만** 쓰고, 누가 무엇을 볼 수 있는지는
각 라우터에서 직접 확인한다 (permissions.py).
"""
from functools import lru_cache

from supabase import Client, create_client

from config import require_supabase


@lru_cache(maxsize=1)
def admin() -> Client:
    url, key = require_supabase()
    return create_client(url, key)
