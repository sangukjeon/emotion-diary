// 서버와 로그인. 표는 직접 읽지 않고 항상 FastAPI 서버(/api)를 거친다.
import { createMockApi } from "./mock.js";

const cfg = window.APP_CONFIG || {};
export const DEMO = new URLSearchParams(location.search).has("demo") || !cfg.SUPABASE_URL || !cfg.SUPABASE_ANON_KEY;

let sb = null;
if (!DEMO) {
  sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "pkce" },
  });
}
const mock = DEMO ? createMockApi() : null;

export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const FRIENDLY = {
  401: "로그인이 만료됐어요. 다시 로그인해 주세요",
  413: "파일이 너무 커요",
  500: "서버에 문제가 생겼어요. 잠시 뒤 다시 해 주세요",
};

export async function api(path, { method = "GET", body, form } = {}) {
  if (DEMO) return mock.request(path, { method, body, form });
  const { data } = await sb.auth.getSession();
  const token = data.session?.access_token;
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (form) payload = form;
  else if (body !== undefined) { headers["Content-Type"] = "application/json"; payload = JSON.stringify(body); }
  let res;
  try {
    res = await fetch(`${cfg.API_BASE || ""}/api${path}`, { method, headers, body: payload });
  } catch {
    throw new ApiError(0, "서버에 연결하지 못했어요. 인터넷이나 서버 상태를 확인해 주세요");
  }
  if (res.status === 204) return null;
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = typeof json.detail === "string" ? json.detail : res.status === 422 ? "입력한 값을 확인해 주세요" : FRIENDLY[res.status];
    throw new ApiError(res.status, detail || "요청을 처리하지 못했어요");
  }
  return json;
}

export const auth = {
  async session() {
    if (DEMO) return mock.session();
    const { data } = await sb.auth.getSession();
    return data.session;
  },
  onChange(cb) {
    if (DEMO) return;
    sb.auth.onAuthStateChange((event, session) => cb(event, session));
  },
  async signIn(email, password) {
    if (DEMO) return mock.signIn();
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw new Error(error.message.includes("Invalid") ? "이메일이나 비밀번호가 맞지 않아요" : error.message);
  },
  async signUp(email, password) {
    if (DEMO) return mock.signIn();
    const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } });
    if (error) throw new Error(error.message);
    return { needsConfirm: !data.session };
  },
  async google() {
    if (DEMO) return mock.signIn();
    const { error } = await sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.origin + location.pathname } });
    if (error) throw new Error(error.message);
  },
  async signOut() {
    if (DEMO) return mock.signOut();
    await sb.auth.signOut();
  },
};
