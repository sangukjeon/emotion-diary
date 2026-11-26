"""감정 일기장 API (FastAPI).

실행: uvicorn main:app --reload --port 8000
모든 주소는 /api 아래에 있다. 화면(frontend/)과 같은 주소로 배포하면 CORS 설정이 필요 없다.
"""
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from analyzer import load_lexicon
from config import ALLOWED_ORIGINS
from routers import diaries, emotions, friends, groups, profiles, upload


@asynccontextmanager
async def lifespan(_: FastAPI):
    load_lexicon()  # 감성사전이 없으면 켜질 때 바로 알린다
    yield


app = FastAPI(title="감정 일기장 API", lifespan=lifespan, docs_url="/api/docs", openapi_url="/api/openapi.json")

if ALLOWED_ORIGINS:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=ALLOWED_ORIGINS,
        allow_methods=["GET", "POST", "PATCH", "DELETE"],
        allow_headers=["Authorization", "Content-Type"],
    )

app.include_router(profiles.router, prefix="/api/profiles", tags=["profiles"])
app.include_router(diaries.router, prefix="/api/diaries", tags=["diaries"])
app.include_router(emotions.router, prefix="/api/emotions", tags=["emotions"])
app.include_router(friends.router, prefix="/api/friends", tags=["friends"])
app.include_router(groups.router, prefix="/api/groups", tags=["groups"])
app.include_router(upload.router, prefix="/api/upload", tags=["upload"])


@app.get("/api/health")
def health():
    return {"ok": True}
