"""KNU 한국어 감성사전으로 일기 글의 감정을 5가지로 나눈다 (AI 모델을 쓰지 않음).

1. 감성사전으로 단어마다 긍정·부정 점수(-2 ~ +2)를 찾는다.
2. 긍정 점수는 기쁨·평온으로, 부정 점수는 슬픔·분노·불안으로 나눈다.
   어느 쪽으로 나눌지는 아래 '단서 단어'가 정한다.
3. 다섯 감정의 합이 100이 되게 바꾼다.

사전 파일은 scripts/download_lexicon.py로 받아 data/SentiWord_info.json에 둔다.
예전 코드는 사전을 못 읽으면 조용히 "평온 60%"를 돌려줘서 원인을 찾기 어려웠다.
이제는 사전이 없으면 서버가 켜질 때 바로 알려 준다.
"""
from __future__ import annotations

import json
import re
from functools import lru_cache
from pathlib import Path

EMOTIONS = ("기쁨", "슬픔", "분노", "평온", "불안")
LEXICON_PATH = Path(__file__).parent / "data" / "SentiWord_info.json"

# 단어가 이 글자로 시작하면 그 감정 쪽 단서로 본다
CUES: dict[str, tuple[str, ...]] = {
    "기쁨": ("기쁘", "기뻐", "행복", "신나", "신났", "즐거", "즐겁", "좋아", "좋았", "웃", "설레", "뿌듯", "최고", "재밌", "재미있", "감사", "고마"),
    "평온": ("편안", "편하", "평온", "평화", "차분", "여유", "느긋", "안정", "쉬", "산책", "잔잔", "포근", "개운", "괜찮"),
    "슬픔": ("슬프", "슬퍼", "슬펐", "우울", "눈물", "울었", "울고", "외롭", "외로", "서운", "허무", "그립", "보고싶", "속상", "힘들", "지쳤", "지친", "아쉽"),
    "분노": ("화나", "화났", "화가", "짜증", "열받", "빡치", "분하", "억울", "싫", "미워", "밉", "답답", "어이없", "황당"),
    "불안": ("불안", "걱정", "초조", "긴장", "무섭", "무서", "두렵", "두려", "떨리", "떨려", "막막", "조마", "겁나", "불편", "마감", "시험"),
}
POSITIVE = ("기쁨", "평온")
NEGATIVE = ("슬픔", "분노", "불안")
NEGATORS = {"안", "못"}
NEGATED_AFTER = ("않", "없", "못하", "못했")

_TOKEN = re.compile(r"[가-힣A-Za-z0-9]+")


@lru_cache(maxsize=1)
def load_lexicon(path: str = str(LEXICON_PATH)) -> dict[str, int]:
    p = Path(path)
    if not p.exists():
        raise FileNotFoundError(
            f"감성사전 파일이 없어요: {p}\n"
            "backend 폴더에서 `python scripts/download_lexicon.py`를 실행해 주세요."
        )
    rows = json.loads(p.read_text(encoding="utf-8"))
    lex: dict[str, int] = {}
    for row in rows:
        try:
            score = int(row["polarity"])
        except (KeyError, ValueError):
            continue
        for key in (row.get("word", ""), row.get("word_root", "")):
            key = key.strip()
            if len(key) >= 2 and " " not in key:
                lex.setdefault(key, score)
    return lex


def _lookup(token: str, lex: dict[str, int]) -> int | None:
    """활용형(예: 행복했다)도 찾게 앞에서부터 가장 긴 사전 단어를 고른다."""
    for end in range(len(token), 1, -1):
        score = lex.get(token[:end])
        if score is not None:
            return score
    return None


def _cue(token: str) -> str | None:
    for emotion, prefixes in CUES.items():
        if token.startswith(prefixes):
            return emotion
    return None


def analyze_text(text: str, lex: dict[str, int] | None = None) -> dict:
    lex = load_lexicon() if lex is None else lex
    tokens = _TOKEN.findall(text or "")

    pos = neg = 0.0
    cue_count = {e: 0.0 for e in EMOTIONS}
    matched = 0

    for i, token in enumerate(tokens):
        score = _lookup(token, lex)
        cue = _cue(token)
        if score is None and cue is None:
            continue
        flipped = (i > 0 and tokens[i - 1] in NEGATORS) or (
            i + 1 < len(tokens) and tokens[i + 1].startswith(NEGATED_AFTER)
        )
        if score is None:
            score = 1 if cue in POSITIVE else -1
        if flipped:
            score = -score
            cue = None  # "안 행복해"는 기쁨 단서가 아니다
        matched += 1
        if score > 0:
            pos += score
        elif score < 0:
            neg += -score
        if cue:
            cue_count[cue] += 1

    raw = {e: 0.0 for e in EMOTIONS}
    if pos:
        weights = {"기쁨": 1.5 + 3 * cue_count["기쁨"], "평온": 1.0 + 3 * cue_count["평온"]}
        total_w = sum(weights.values())
        for e in POSITIVE:
            raw[e] = pos * weights[e] / total_w
    if neg:
        weights = {e: 1.0 + 3 * cue_count[e] for e in NEGATIVE}
        total_w = sum(weights.values())
        for e in NEGATIVE:
            raw[e] = neg * weights[e] / total_w
    # 감정 단어가 적으면 평온 쪽으로 기운다 (짧은 담담한 글)
    raw["평온"] += max(0.0, 2.0 - (pos + neg)) * 0.5

    total = sum(raw.values())
    if total == 0:
        scores = {e: (100 if e == "평온" else 0) for e in EMOTIONS}
    else:
        scores = {e: round(raw[e] * 100 / total) for e in EMOTIONS}
        # 반올림 차이를 가장 큰 감정에 더해 합을 100으로
        top = max(scores, key=scores.get)
        scores[top] += 100 - sum(scores.values())

    return {
        "scores": scores,
        "main": max(scores, key=scores.get),
        "matched_words": matched,
    }
