// 이 파일을 config.js로 복사해서 값을 채워 주세요. config.js는 Git에 올라가지 않아요.
// 여기에는 공개해도 되는 값만 넣어요. service_role 키는 절대 넣지 마세요 (서버 .env에만).
window.APP_CONFIG = {
  // Supabase 대시보드 → Project Settings → API
  SUPABASE_URL: "https://your-project-ref.supabase.co",
  // 공개 키 (anon 또는 sb_publishable_…). 로그인에만 쓰고, 표는 서버를 거쳐서만 읽어요.
  SUPABASE_ANON_KEY: "",
  // API 주소. 화면과 같은 주소로 배포하면 빈 문자열, Live Server 개발 중이면 "http://127.0.0.1:8000"
  API_BASE: "",
};
