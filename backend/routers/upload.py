import uuid
from typing import Literal

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile

from config import IMAGE_BUCKET, MAX_IMAGE_BYTES
from db import admin
from deps import CurrentUser, get_current_user

router = APIRouter()

# 파일 이름이 아니라 첫 몇 바이트(파일 머리)로 종류를 확인한다
SIGNATURES = {
    b"\x89PNG\r\n\x1a\n": ("png", "image/png"),
    b"\xff\xd8\xff": ("jpg", "image/jpeg"),
    b"GIF87a": ("gif", "image/gif"),
    b"GIF89a": ("gif", "image/gif"),
}


def _kind(data: bytes) -> tuple[str, str] | None:
    for magic, kind in SIGNATURES.items():
        if data.startswith(magic):
            return kind
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return ("webp", "image/webp")
    return None


@router.post("/image", status_code=201)
async def upload_image(
    file: UploadFile = File(...),
    kind: Literal["diary", "avatar"] = Query(default="diary"),
    user: CurrentUser = Depends(get_current_user),
):
    data = await file.read(MAX_IMAGE_BYTES + 1)
    if len(data) > MAX_IMAGE_BYTES:
        raise HTTPException(413, "사진은 5MB까지 올릴 수 있어요")
    found = _kind(data)
    if not found:
        raise HTTPException(415, "PNG·JPG·GIF·WEBP 사진만 올릴 수 있어요")
    ext, content_type = found
    # 경로를 추측할 수 없게 무작위 이름을 쓴다
    path = f"{kind}/{user.id}/{uuid.uuid4().hex}.{ext}"
    bucket = admin().storage.from_(IMAGE_BUCKET)
    bucket.upload(path, data, {"content-type": content_type, "upsert": "false"})
    return {"image_url": bucket.get_public_url(path).rstrip("?")}
