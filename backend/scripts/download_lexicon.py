"""KNU 한국어 감성사전(SentiWord_info.json)을 받아 backend/data/에 둔다.

출처: 군산대학교 KNU 한국어 감성사전 — https://github.com/park1200656/KnuSentiLex
사전 파일은 이 저장소에 함께 올리지 않는다. 사용 조건은 원 저장소를 확인해 주세요.
"""
import json
import sys
import urllib.request
from pathlib import Path

URL = "https://raw.githubusercontent.com/park1200656/KnuSentiLex/master/data/SentiWord_info.json"
DEST = Path(__file__).resolve().parent.parent / "data" / "SentiWord_info.json"


def main() -> int:
    DEST.parent.mkdir(parents=True, exist_ok=True)
    print(f"받는 중: {URL}")
    with urllib.request.urlopen(URL, timeout=60) as res:
        body = res.read()
    rows = json.loads(body.decode("utf-8-sig"))
    if not isinstance(rows, list) or not rows:
        print("받은 파일 모양이 예상과 달라요.")
        return 1
    DEST.write_text(json.dumps(rows, ensure_ascii=False), encoding="utf-8")
    print(f"저장했어요: {DEST} (단어 {len(rows)}개)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
