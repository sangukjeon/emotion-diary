# 감정 일기장

> 오늘의 마음을 한 줄로 남기면, **KNU 한국어 감성사전**이 기쁨·평온·슬픔·불안·분노 다섯 가지로 나눠 보여 주는 소셜 일기 웹앱

🏆 **2026년도 상반기 SW중심대학 오픈소스 AI·SW활용 경진대회** 프로토타입 부문 **단정상(2등)** 수상 (우송대학교)

**[목업 둘러보기 →](https://sangukjeon.github.io/emotion-diary/)** 서버 없이 예시 데이터로 모든 화면을 볼 수 있어요

<p>
  <img src="docs/screenshots/home.png" width="200" alt="홈 화면">
  <img src="docs/screenshots/result.png" width="200" alt="감정 분석 결과">
  <img src="docs/screenshots/analysis.png" width="200" alt="주간 감정 그래프">
  <img src="docs/screenshots/story.png" width="200" alt="친구 스토리">
</p>

## 왜 만들었나요

요즘 "나 혹시 ADHD 아닐까?", "나 우울한 건가?" 하고 스스로를 의심하는 사람이 많지만, 정신건강의학과를 찾는 것은 여전히 부담스럽습니다.
감정 일기장은 진단 전에 **내 감정을 스스로 기록하고 패턴을 살펴보는 가벼운 첫걸음**을 목표로 합니다.
일기를 쓰기만 하면 감정 점수가 매겨지고, 일주일 흐름이 그래프로 보입니다.
친한 친구·소규모 그룹과는 SNS처럼 꾸미지 않고 솔직한 마음을 나눌 수 있습니다.

> 감정 점수는 단어를 세어 낸 값이라 **의학적 진단이 아닙니다.** 힘든 마음이 오래가면 전문가와 이야기해 보세요 (정신건강 상담전화 1577-0199).

## 주요 기능

| 기능 | 설명 |
|---|---|
| 일기 + 감정 분석 | 글·사진으로 일기를 쓰면 저장과 동시에 감정 5가지 점수(합 100)를 계산 |
| 감정 그래프 | 최근 7일 하루 평균 감정 흐름(한국 날짜 기준), 지금까지의 대표 감정 비율 |
| 24시간 스토리 | "친구 스토리"로 쓴 일기는 친구에게 24시간 보이고 사라짐. 본 친구 목록 확인 |
| 친구 | `닉네임#1234` 태그로 찾기, 요청·수락·거절·끊기 |
| 그룹 일기장 | 그룹 만들기, 친구 초대, 일기 공유·내리기, 관리자 멤버 내보내기·그룹 삭제 |
| 로그인 | 이메일, Google (Supabase Auth) |

## 감정 분석 방식 (AI 모델을 쓰지 않음)

`backend/analyzer.py`

1. 글을 단어로 나누고, [KNU 한국어 감성사전](https://github.com/park1200656/KnuSentiLex)에서 단어마다 긍정·부정 점수(-2 ~ +2)를 찾습니다. 활용형(`행복했다`)도 찾게 가장 긴 사전 단어를 고릅니다.
2. `안`·`못`이 앞에 있거나 `않다`·`없다`가 뒤에 오면 점수를 뒤집습니다 (`행복하지 않았다`).
3. 긍정 점수는 기쁨·평온으로, 부정 점수는 슬픔·불안·분노로 나눕니다. 어느 쪽으로 나눌지는 단서 단어(`걱정`→불안, `짜증`→분노 등)가 정합니다.
4. 다섯 감정의 합이 100이 되게 바꿉니다.

```
"시험이 내일인데 너무 불안하고 걱정돼"  →  불안 84 · 슬픔 8 · 분노 8
"카페에서 여유롭게 책 읽으며 편안한 하루" →  평온 82 · 기쁨 18
```

## 기술 구성

```
휴대폰 브라우저
  ├─ /       → frontend/ (HTML·CSS·JS, 빌드 없음)
  └─ /api/*  → backend/ FastAPI ─→ Supabase (PostgreSQL · Auth · Storage)
```

| 역할 | 기술 |
|---|---|
| 화면 | HTML/CSS/JavaScript(모듈), Chart.js, Lucide 아이콘, Pretendard |
| 서버 | Python FastAPI, uvicorn |
| DB·로그인·사진 | Supabase |
| 감정 분석 | KNU 한국어 감성사전 + 직접 만든 분석기 |
| 배포 예시 | Ubuntu + Apache2 리버스 프록시 + systemd (`deploy/`) |

디자인 규칙은 [DESIGN.md](DESIGN.md)에 있습니다.

## 보안 설계

- **비밀값은 저장소에 없습니다.** `backend/.env`와 `frontend/js/config.js`는 `.gitignore`에 있고, `*.example` 파일만 올립니다.
- 화면은 Supabase 표를 직접 읽지 않고 **항상 FastAPI 서버를 거칩니다.** 모든 표에 RLS를 켜고 공개 키(anon) 권한을 없앴습니다(`supabase/schema.sql`).
- service_role 키는 서버에만 있고, 누가 무엇을 볼 수 있는지는 `backend/permissions.py` 한곳에서 정합니다.
  - 일기는 **내 것 / 친구의 24시간 스토리 / 내가 속한 그룹에 공유된 것**만 볼 수 있습니다.
- id는 uuid 모양만 받고, 사진은 파일 머리(바이트)로 종류를 확인하며 5MB까지만 받습니다.
- 사용자가 쓴 글은 화면에 `textContent`로만 넣습니다 (XSS 방지).

## 직접 실행하기

### 1. Supabase 준비
1. [Supabase](https://supabase.com)에서 프로젝트를 만듭니다.
2. **SQL Editor**에 `supabase/schema.sql`을 붙여 넣고 실행합니다 (표·RLS·사진 버킷).
3. Google 로그인을 쓰려면 **Authentication → Providers → Google**을 켜고, **URL Configuration**에 화면 주소를 넣습니다.

### 2. 서버
```bash
cd backend
python -m venv venv
venv\Scripts\activate          # macOS·Linux: source venv/bin/activate
pip install -r requirements.txt
python scripts/download_lexicon.py   # 감성사전 받기 (저장소에는 없음)
copy .env.example .env          # macOS·Linux: cp .env.example .env  → 값 채우기
uvicorn main:app --reload --port 8000
```
API 문서: http://127.0.0.1:8000/api/docs

### 3. 화면
```bash
cd frontend/js
copy config.example.js config.js   # 공개 URL·공개 키, API_BASE="http://127.0.0.1:8000"
```
VS Code **Live Server**로 `frontend/index.html`을 엽니다.

> `config.js`가 없거나 주소 끝에 `?demo`를 붙이면 **둘러보기 모드**로 열려요. 서버 없이 예시 데이터로 모든 화면을 볼 수 있습니다.

### 4. 테스트
```bash
cd backend
pip install pytest httpx
python -m pytest -q
```
가짜 Supabase(메모리)로 권한 규칙(남의 비공개 일기 차단, 스토리 만료, 그룹 권한 등)과 감정 분석을 확인합니다.

## 폴더 구조

```
emotion-diary/
├─ backend/
│  ├─ main.py            FastAPI 앱, /api 라우터 등록
│  ├─ analyzer.py        KNU 감성사전 감정 분석
│  ├─ permissions.py     열람 권한 규칙
│  ├─ deps.py · db.py · config.py
│  ├─ routers/           profiles · diaries · emotions · friends · groups · upload
│  ├─ scripts/download_lexicon.py
│  └─ tests/
├─ frontend/
│  ├─ index.html
│  ├─ css/               tokens.css (디자인 토큰) · app.css
│  └─ js/                app.js · api.js · ui.js · mock.js(둘러보기) · config.example.js
├─ supabase/schema.sql
├─ deploy/               systemd · Apache 예시
└─ DESIGN.md
```

## 출처

- 감정 분석 사전: 군산대학교 **KNU 한국어 감성사전** (KnuSentiLex). 사전 파일은 이 저장소에 포함하지 않으며, 사용 조건은 원 저장소를 따릅니다.
- 아이콘: [Lucide](https://lucide.dev) (ISC) · 글꼴: [Pretendard](https://github.com/orioncactus/pretendard) (OFL) · 그래프: [Chart.js](https://www.chartjs.org) (MIT)
