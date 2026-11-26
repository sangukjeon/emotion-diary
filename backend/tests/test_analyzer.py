import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from analyzer import EMOTIONS, LEXICON_PATH, analyze_text  # noqa: E402

pytestmark = pytest.mark.skipif(not LEXICON_PATH.exists(), reason="감성사전이 없어요 (scripts/download_lexicon.py)")


@pytest.mark.parametrize("text, main", [
    ("오늘 친구랑 놀아서 너무 행복했다 정말 즐거웠어", "기쁨"),
    ("시험이 내일인데 너무 불안하고 걱정돼", "불안"),
    ("팀플 조원이 연락을 안 해서 진짜 짜증나고 화났다", "분노"),
    ("혼자 있으니까 외롭고 슬퍼서 눈물이 났다", "슬픔"),
    ("카페에서 여유롭게 책 읽으며 편안한 하루", "평온"),
])
def test_main_emotion(text, main):
    assert analyze_text(text)["main"] == main


def test_scores_add_to_100():
    for text in ("", "밥 먹었다", "행복하고 슬프고 화나고 불안했다"):
        scores = analyze_text(text)["scores"]
        assert set(scores) == set(EMOTIONS)
        assert sum(scores.values()) == 100


def test_negation_flips():
    assert analyze_text("오늘은 행복하지 않았다")["scores"]["기쁨"] == 0


def test_tiny_lexicon_without_file():
    lex = {"좋다": 2, "싫다": -2}
    assert analyze_text("좋다", lex)["main"] == "기쁨"
