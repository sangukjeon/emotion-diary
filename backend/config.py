"""환경변수 읽기. 비밀값은 .env(커밋 안 함)나 서버 환경변수에만 둔다."""
import os

from dotenv import load_dotenv

load_dotenv()


def _need(name: str) -> str:
    value = os.getenv(name, "").strip()
    if not value:
        raise RuntimeError(f"환경변수 {name}가 비어 있어요. backend/.env.example을 참고해 주세요.")
    return value


SUPABASE_URL = os.getenv("SUPABASE_URL", "").strip()
SUPABASE_SERVICE_ROLE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()

# 쉼표로 구분한 허용 주소. 화면과 API를 같은 주소로 배포하면 비워 둬도 된다.
ALLOWED_ORIGINS = [o.strip() for o in os.getenv("ALLOWED_ORIGINS", "").split(",") if o.strip()]

IMAGE_BUCKET = os.getenv("IMAGE_BUCKET", "diary-images")
MAX_IMAGE_BYTES = 5 * 1024 * 1024
STORY_HOURS = 24
TIMEZONE = "Asia/Seoul"


def require_supabase() -> tuple[str, str]:
    return _need("SUPABASE_URL"), _need("SUPABASE_SERVICE_ROLE_KEY")
