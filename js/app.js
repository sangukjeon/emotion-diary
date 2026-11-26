// 감정 일기장 화면. 화면 규칙은 DESIGN.md.
import { api, auth, DEMO } from "./api.js";
import {
  el, icon, paintIcons, toast, openSheet, confirmSheet, emptyState, busy,
  EMOTIONS, EMOTION_ORDER, emoClass, emoTag, emoIcon, emotionBars,
  avatar, nameWithTag, dateLabel, timeAgo, hoursLeft,
} from "./ui.js";

const root = document.getElementById("app");
const state = { me: null, tab: "home", groups: null, charts: [] };

const TABS = [
  { id: "home", label: "홈", icon: "house" },
  { id: "analysis", label: "분석", icon: "chart-line" },
  { id: "friends", label: "친구", icon: "users" },
  { id: "groups", label: "그룹", icon: "book-open" },
  { id: "me", label: "나", icon: "circle-user" },
];

function mount(...nodes) {
  state.charts.forEach((c) => c.destroy());
  state.charts = [];
  root.replaceChildren(...nodes);
  paintIcons(root);
}
function paint(node) { paintIcons(node); return node; }
function loading() { return el("div", { class: "loading" }, el("div", { class: "spinner", role: "status", "aria-label": "불러오는 중" })); }
function failBox(e, retry) {
  return el("div", { class: "card", style: { textAlign: "center" } },
    el("p", { class: "t-body3", text: e.message, style: { marginTop: 0 } }),
    el("button", { class: "btn btn-sm", onclick: retry }, icon("rotate-cw"), "다시 불러오기"));
}

// ───────────────────────── 시작 ─────────────────────────
async function start() {
  auth.onChange((event) => {
    if (event === "SIGNED_IN" && !state.me) boot();
    if (event === "SIGNED_OUT") { state.me = null; showAuth(); }
  });
  await boot();
}

async function boot() {
  const session = await auth.session();
  if (!session) return showAuth();
  try {
    state.me = await api("/profiles/me");
    showApp();
  } catch (e) {
    if (e.status === 404) return showNickname();
    if (e.status === 401) { await auth.signOut(); return showAuth(); }
    mount(el("div", { class: "screen" }, failBox(e, boot)));
  }
}

// ───────────────────────── 로그인 ─────────────────────────
function showAuth() {
  let mode = "signin";
  const email = el("input", { class: "input", type: "email", id: "email", autocomplete: "email", placeholder: "you@example.com", required: true });
  const pw = el("input", { class: "input", type: "password", id: "pw", autocomplete: "current-password", placeholder: "8자 이상", minlength: 8, required: true });
  const err = el("p", { class: "error-text", role: "alert" });
  const submit = el("button", { class: "btn btn-main", type: "submit" }, "로그인하기");
  const switchText = el("span", { class: "muted t-body3", text: "처음이신가요?" });
  const switchBtn = el("button", { class: "link-btn", type: "button", onclick: toggle }, "회원가입하기");

  function toggle() {
    mode = mode === "signin" ? "signup" : "signin";
    submit.textContent = mode === "signin" ? "로그인하기" : "가입하기";
    switchText.textContent = mode === "signin" ? "처음이신가요?" : "이미 계정이 있나요?";
    switchBtn.textContent = mode === "signin" ? "회원가입하기" : "로그인하기";
    pw.autocomplete = mode === "signin" ? "current-password" : "new-password";
    err.textContent = "";
  }

  const form = el("form", {
    novalidate: true,
    onsubmit: async (e) => {
      e.preventDefault();
      err.textContent = "";
      if (!email.value.includes("@")) return (err.textContent = "이메일을 확인해 주세요");
      if (pw.value.length < 8) return (err.textContent = "비밀번호는 8자 이상이에요");
      busy(submit, true);
      try {
        if (mode === "signin") await auth.signIn(email.value.trim(), pw.value);
        else {
          const r = await auth.signUp(email.value.trim(), pw.value);
          if (r?.needsConfirm) { busy(submit, false); toggle(); return toast("메일함에서 인증 링크를 눌러 주세요"); }
        }
        await boot();
      } catch (ex) { err.textContent = ex.message; busy(submit, false); }
    },
  },
    el("div", { class: "field" }, el("label", { for: "email", text: "이메일" }), email),
    el("div", { class: "field" }, el("label", { for: "pw", text: "비밀번호" }), pw),
    err, submit,
  );

  mount(el("main", { class: "auth" },
    el("div", { class: "auth-hero" },
      el("div", { class: "emo-strip" }, EMOTION_ORDER.map(emoIcon)),
      el("h1", { class: "logo", style: { margin: 0 } }, "감정 일기장", el("span", { class: "logo-dot" })),
      el("p", { class: "t-title2 muted", text: "오늘의 마음을 한 줄로 남겨 보세요", style: { fontWeight: 400 } }),
    ),
    form,
    el("div", { class: "or", text: "또는" }),
    el("button", { class: "btn btn-block", type: "button", onclick: async () => { try { await auth.google(); if (DEMO) boot(); } catch (ex) { toast(ex.message); } } },
      icon("log-in"), "Google로 계속하기"),
    el("p", { class: "row", style: { justifyContent: "center", marginTop: "16px" } }, switchText, switchBtn),
    DEMO ? el("p", { class: "notice soft", style: { marginTop: "8px" } }, icon("info"), "둘러보기 모드예요. 예시 데이터로 화면을 보여 줘요") : null,
  ));
}

function showNickname() {
  const input = el("input", { class: "input", id: "nick", maxlength: 12, placeholder: "예: 상욱", autocomplete: "nickname" });
  const err = el("p", { class: "error-text", role: "alert" });
  const btn = el("button", { class: "btn btn-main", type: "submit" }, "시작하기");
  mount(el("main", { class: "auth" },
    el("div", { class: "auth-hero" },
      el("h1", { class: "t-heading", text: "어떻게 불러 드릴까요?" }),
      el("p", { class: "muted", text: "닉네임 뒤에 #1234 같은 번호가 붙어요. 친구는 이 이름으로 나를 찾아요.", style: { margin: 0 } }),
    ),
    el("form", {
      onsubmit: async (e) => {
        e.preventDefault();
        if (!/^[가-힣A-Za-z0-9_]{1,12}$/.test(input.value.trim())) return (err.textContent = "한글·영문·숫자·밑줄로 12자까지 쓸 수 있어요");
        busy(btn, true);
        try { state.me = await api("/profiles/me", { method: "POST", body: { nickname: input.value.trim() } }); showApp(); }
        catch (ex) { err.textContent = ex.message; busy(btn, false); }
      },
    }, el("div", { class: "field" }, el("label", { for: "nick", text: "닉네임" }), input), err, btn),
  ));
  input.focus();
}

// ───────────────────────── 틀 ─────────────────────────
function showApp() {
  const body = el("div", { id: "view" });
  const nav = el("nav", { class: "tabbar", "aria-label": "메뉴" },
    TABS.map((t) => el("button", {
      class: "tab", "data-tab": t.id, "aria-current": t.id === state.tab ? "page" : null,
      onclick: () => go(t.id),
    }, icon(t.icon), t.label)));
  const demoBar = DEMO
    ? el("div", { class: "demo-bar", role: "note" }, icon("info"), "둘러보기 모드 · 예시 데이터예요. 새로 고치면 처음으로 돌아가요")
    : null;
  mount(demoBar, body, nav);
  go(state.tab);
}

function go(tab) {
  state.tab = tab;
  root.querySelectorAll(".tab").forEach((b) => { if (b.dataset.tab !== tab) b.removeAttribute("aria-current"); else b.setAttribute("aria-current", "page"); });
  state.charts.forEach((c) => c.destroy());
  state.charts = [];
  const view = root.querySelector("#view");
  const screens = { home: homeScreen, analysis: analysisScreen, friends: friendsScreen, groups: groupsScreen, me: meScreen };
  view.replaceChildren(paint(screens[tab]()));
  window.scrollTo(0, 0);
}

function topbar(title, ...actions) {
  return el("header", { class: "topbar" },
    title === "logo" ? el("span", { class: "logo" }, "감정 일기장", el("span", { class: "logo-dot" })) : el("h1", { class: "t-title2", text: title }),
    actions);
}

// ───────────────────────── 홈 ─────────────────────────
function homeScreen() {
  const storyRow = el("div", { class: "stories", role: "list", "aria-label": "스토리" }, loading());
  const mood = el("div");
  const list = el("div", { class: "list" }, el("div", { class: "skeleton" }), el("div", { class: "skeleton" }));

  async function load() {
    try {
      const [stories, diaries] = await Promise.all([api("/diaries/stories"), api("/diaries/")]);
      renderStories(storyRow, stories);
      renderMood(mood, diaries[0]);
      list.replaceChildren(...(diaries.length
        ? diaries.map((d) => diaryCard(d, () => openDiary(d.id, load)))
        : [emptyState("notebook-pen", "아직 쓴 일기가 없어요", "아래 버튼으로 오늘의 마음을 남겨 보세요")]));
      paintIcons(list); paintIcons(storyRow); paintIcons(mood);
    } catch (e) { list.replaceChildren(failBox(e, load)); paintIcons(list); }
  }
  load();

  return el("div", {},
    topbar("logo", el("button", { class: "icon-btn", "aria-label": "새로 고치기", onclick: load }, icon("rotate-cw"))),
    el("main", { class: "screen" },
      el("section", { class: "section" }, storyRow),
      el("section", { class: "section" }, mood),
      el("section", { class: "section" },
        el("div", { class: "section-head" }, el("h2", { class: "t-title2", text: "내 일기" })),
        list),
    ),
    el("div", { class: "plate" }, el("button", { class: "btn btn-main", onclick: () => openWrite(load) }, icon("pen-line"), "오늘 일기 쓰기")),
  );
}

function renderStories(box, groups) {
  const mine = groups.find((g) => g.is_me);
  const others = groups.filter((g) => !g.is_me);
  const meBtn = el("button", {
    class: `story ${mine ? "" : ""}`, role: "listitem",
    "aria-label": mine ? `내 스토리 ${mine.stories.length}개 보기` : "내 스토리 올리기",
    onclick: () => (mine ? openStories(groups, groups.indexOf(mine)) : openWrite(null, "friends")),
  },
    el("span", { class: "ring" }, avatar(state.me), mine ? null : el("span", { class: "plus" }, icon("plus"))),
    el("span", { class: "name", text: "내 스토리" }));
  const items = others.map((g) => el("button", {
    class: `story ${g.has_unread ? "unread" : ""}`, role: "listitem",
    "aria-label": `${g.user?.username} 스토리 ${g.stories.length}개${g.has_unread ? ", 안 읽음" : ""}`,
    onclick: () => openStories(groups, groups.indexOf(g)),
  }, el("span", { class: "ring" }, avatar(g.user)), el("span", { class: "name", text: (g.user?.username || "").split("#")[0] })));
  box.replaceChildren(meBtn, ...items);
  if (!others.length) box.append(el("p", { class: "t-body3 muted", style: { alignSelf: "center", margin: "0 0 18px 4px" }, text: "친구의 24시간 스토리가 여기 보여요" }));
}

function renderMood(box, latest) {
  if (!latest?.main_emotion) { box.replaceChildren(); return; }
  const isToday = new Date(latest.created_at).toDateString() === new Date().toDateString();
  box.replaceChildren(el("div", { class: `card mood-card ${emoClass(latest.main_emotion)}` },
    emoIcon(latest.main_emotion),
    el("div", {},
      el("p", { class: "t-caption muted", text: isToday ? "오늘의 마음" : "가장 최근의 마음", style: { margin: 0, fontWeight: 400 } }),
      el("p", { class: "t-title1", style: { margin: 0 } }, `${latest.main_emotion} `, el("span", { style: { color: "var(--e-text)" }, text: `${latest.emotions[latest.main_emotion]}%` })),
    )));
}

function diaryCard(d, onclick, { author = false } = {}) {
  return el("button", { class: "card card-press diary-card", onclick, "aria-label": `${dateLabel(d.created_at)} 일기, ${d.main_emotion || "분석 전"}` },
    el("div", {},
      el("div", { class: "meta" },
        author && d.author ? el("span", { class: "t-caption", text: d.author.username.split("#")[0], style: { color: "var(--text-strong)" } }) : null,
        el("span", { class: "t-caption muted", text: dateLabel(d.created_at), style: { fontWeight: 400 } }),
        emoTag(d.main_emotion),
        d.visibility === "friends" ? el("span", { class: "tag tag-info" }, icon("users"), "친구") : null,
      ),
      el("p", { class: "preview", text: d.content, style: { margin: 0 } }),
    ),
    d.image_url ? el("img", { class: "thumb", src: d.image_url, alt: "", loading: "lazy" }) : el("span"),
  );
}

// ───────────────────────── 일기 쓰기 ─────────────────────────
async function openWrite(onDone, presetVisibility = "private") {
  let visibility = presetVisibility;
  let file = null;
  const chosen = new Set();
  const text = el("textarea", { class: "textarea", id: "write", maxlength: 5000, placeholder: "오늘 어떤 일이 있었나요? 느낀 그대로 적어 보세요", "aria-label": "일기 내용" });
  const count = el("span", { class: "hint", text: "0 / 5000" });
  text.addEventListener("input", () => { count.textContent = `${text.value.length} / 5000`; });

  const seg = el("div", { class: "segment", role: "group", "aria-label": "공개 범위" });
  const segBtn = (value, ic, label) => el("button", {
    type: "button", "aria-pressed": String(visibility === value),
    onclick: () => { visibility = value; seg.querySelectorAll("button").forEach((b, i) => b.setAttribute("aria-pressed", String((i === 0 ? "private" : "friends") === value))); },
  }, icon(ic), label);
  seg.append(segBtn("private", "lock", "나만 보기"), segBtn("friends", "users", "친구 스토리"));

  const photoBox = el("div", { class: "photo-pick" });
  const fileInput = el("input", { type: "file", accept: "image/png,image/jpeg,image/gif,image/webp", hidden: true, onchange: () => {
    const f = fileInput.files[0];
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) { fileInput.value = ""; return toast("사진은 5MB까지 올릴 수 있어요"); }
    file = f; drawPhoto();
  } });
  function drawPhoto() {
    photoBox.replaceChildren(fileInput, file
      ? el("div", { class: "photo-preview" }, el("img", { src: URL.createObjectURL(file), alt: "첨부한 사진" }),
          el("button", { type: "button", class: "icon-btn", "aria-label": "사진 빼기", onclick: () => { file = null; fileInput.value = ""; drawPhoto(); } }, icon("x")))
      : el("button", { type: "button", class: "btn btn-sm", onclick: () => fileInput.click() }, icon("image-plus"), "사진 넣기"));
    paintIcons(photoBox);
  }
  drawPhoto();

  const groupBox = el("div", { class: "chips" });
  const save = el("button", { class: "btn btn-main", type: "button" }, "저장하고 분석하기");

  const s = openSheet({
    title: "오늘의 일기",
    body: el("div", {},
      el("div", { class: "field" }, text, el("div", { class: "row", style: { justifyContent: "flex-end" } }, count)),
      el("div", { class: "field" }, el("label", { text: "공개 범위" }), seg,
        el("p", { class: "hint", text: "친구 스토리는 24시간 동안 친구에게 보이고 저절로 사라져요", style: { margin: 0 } })),
      el("div", { class: "field" }, el("label", { text: "사진" }), photoBox),
      el("div", { class: "field" }, el("label", { text: "그룹에도 올리기" }), groupBox),
      el("div", { class: "sheet-actions" }, save),
    ),
  });

  try {
    state.groups = await api("/groups/");
    groupBox.replaceChildren(...(state.groups.length
      ? state.groups.map((g) => el("button", {
          type: "button", class: "chip", "aria-pressed": "false",
          onclick: (e) => { const on = !chosen.has(g.id); on ? chosen.add(g.id) : chosen.delete(g.id); e.currentTarget.setAttribute("aria-pressed", String(on)); },
        }, g.name))
      : [el("p", { class: "hint", text: "가입한 그룹이 없어요", style: { margin: 0 } })]));
  } catch { groupBox.replaceChildren(el("p", { class: "hint", text: "그룹을 불러오지 못했어요", style: { margin: 0 } })); }

  save.addEventListener("click", async () => {
    if (!text.value.trim()) { text.focus(); return toast("일기 내용을 적어 주세요"); }
    busy(save, true, "분석하는 중");
    try {
      let image_url = null;
      if (file) {
        const form = new FormData(); form.append("file", file);
        image_url = (await api("/upload/image?kind=diary", { method: "POST", form })).image_url;
      }
      const diary = await api("/diaries/", { method: "POST", body: { content: text.value, image_url, visibility, group_ids: [...chosen] } });
      s.close();
      showResult(diary);
      (onDone || (() => go("home")))();
    } catch (e) { toast(e.message); busy(save, false); }
  });
}

function showResult(d) {
  const s = openSheet({
    title: "오늘의 감정",
    body: el("div", {},
      el("div", { class: `mood-card ${emoClass(d.main_emotion)}`, style: { marginBottom: "20px" } },
        emoIcon(d.main_emotion),
        el("div", {},
          el("p", { class: "t-heading", text: d.main_emotion }),
          el("p", { class: "t-body3 muted", text: d.matched_words ? `감정 단어 ${d.matched_words}개를 찾았어요` : "감정 단어를 찾지 못해서 평온으로 봤어요", style: { margin: 0 } }))),
      emotionBars(d.emotions),
      el("div", { class: "sheet-actions" }, el("button", { class: "btn btn-main", onclick: () => s.close() }, "확인했어요")),
    ),
  });
}

// ───────────────────────── 일기 자세히 ─────────────────────────
async function openDiary(id, onChange) {
  const body = el("div", {}, loading());
  const s = openSheet({ title: "일기", body });
  try {
    const d = await api(`/diaries/${id}`);
    const mine = d.user_id === state.me.id;
    const actions = el("div", { class: "sheet-actions" });
    if (mine) {
      if (d.visibility === "friends" && Date.now() - new Date(d.created_at) < 864e5) {
        actions.append(el("button", { class: "btn btn-block", onclick: () => openViewers(d.id) }, icon("eye"), "본 친구 보기"));
      }
      actions.append(
        el("button", { class: "btn btn-block", onclick: () => openShareToGroup(d.id) }, icon("share-2"), "그룹에 공유하기"),
        el("button", { class: "btn btn-block btn-danger", onclick: async () => {
          if (!(await confirmSheet({ title: "이 일기를 지울까요?", message: "지운 일기와 감정 기록은 되돌릴 수 없어요", ok: "지우기", danger: true }))) return;
          try { await api(`/diaries/${d.id}`, { method: "DELETE" }); s.close(); toast("일기를 지웠어요"); onChange?.(); } catch (e) { toast(e.message); }
        } }, icon("trash-2"), "지우기"),
      );
    }
    body.replaceChildren(
      el("div", { class: "row", style: { marginBottom: "12px", flexWrap: "wrap" } },
        !mine && d.author ? el("span", { class: "t-caption", text: d.author.username }) : null,
        el("span", { class: "t-caption muted", text: dateLabel(d.created_at), style: { fontWeight: 400 } }),
        d.visibility === "friends" ? el("span", { class: "tag tag-info" }, icon("users"), "친구 스토리") : el("span", { class: "tag" }, icon("lock"), "나만 보기")),
      el("p", { class: "diary-body", text: d.content, style: { margin: 0 } }),
      d.image_url ? el("img", { class: "diary-photo", src: d.image_url, alt: "일기 사진" }) : null,
      el("div", { class: "section" }, el("h3", { class: "t-title2", text: "감정 분석", style: { marginBottom: "12px" } }), emotionBars(d.emotions)),
      actions,
    );
    paintIcons(body);
  } catch (e) { body.replaceChildren(failBox(e, () => { s.close(); openDiary(id, onChange); })); paintIcons(body); }
}

async function openViewers(id) {
  const body = el("div", {}, loading());
  openSheet({ title: "본 친구", body });
  try {
    const list = await api(`/diaries/${id}/viewers`);
    body.replaceChildren(list.length
      ? el("div", { class: "divided" }, list.map((v) => el("div", { class: "person" }, avatar(v.user),
          el("div", { class: "who" }, nameWithTag(v.user?.username), el("div", { class: "t-caption muted", text: timeAgo(v.viewed_at), style: { fontWeight: 400 } })))))
      : emptyState("eye-off", "아직 본 친구가 없어요"));
  } catch (e) { body.replaceChildren(failBox(e, () => openViewers(id))); }
  paintIcons(body);
}

async function openShareToGroup(diaryId) {
  const body = el("div", {}, loading());
  openSheet({ title: "그룹에 공유하기", body });
  try {
    const groups = await api("/groups/");
    body.replaceChildren(groups.length
      ? el("div", { class: "divided" }, groups.map((g) => {
          const b = el("button", { class: "btn btn-sm", onclick: async () => {
            busy(b, true);
            try { await api(`/groups/${g.id}/diaries/${diaryId}`, { method: "POST" }); b.textContent = "공유했어요"; } catch (e) { toast(e.message); busy(b, false); }
          } }, "공유하기");
          return el("div", { class: "person" }, el("div", { class: "who" }, el("div", { class: "name", text: g.name }), el("div", { class: "t-caption muted", text: `멤버 ${g.member_count}명`, style: { fontWeight: 400 } })), b);
        }))
      : emptyState("book-open", "가입한 그룹이 없어요", "그룹 탭에서 그룹을 만들어 보세요"));
  } catch (e) { body.replaceChildren(failBox(e, () => openShareToGroup(diaryId))); }
  paintIcons(body);
}

// ───────────────────────── 스토리 보기 ─────────────────────────
function openStories(groups, startIndex) {
  let gi = startIndex, si = 0, timer = null;
  const prevFocus = document.activeElement;
  const view = el("div", { class: "story-view", role: "dialog", "aria-modal": "true", "aria-label": "스토리" });
  document.body.append(view);
  const onKey = (e) => { if (e.key === "Escape") close(); if (e.key === "ArrowRight") next(); if (e.key === "ArrowLeft") prev(); };
  document.addEventListener("keydown", onKey);
  const first = groups[gi].stories.findIndex((s) => !s.is_read);
  si = first >= 0 ? first : 0;

  function close() { clearTimeout(timer); view.remove(); document.removeEventListener("keydown", onKey); prevFocus?.focus?.(); go("home"); }
  function next() {
    if (si < groups[gi].stories.length - 1) si++;
    else if (gi < groups.length - 1) { gi++; si = 0; }
    else return close();
    draw();
  }
  function prev() {
    if (si > 0) si--;
    else if (gi > 0) { gi--; si = groups[gi].stories.length - 1; }
    draw();
  }
  function draw() {
    clearTimeout(timer);
    const g = groups[gi], s = g.stories[si];
    if (!g.is_me && !s.is_read) { s.is_read = true; api(`/diaries/${s.id}/view`, { method: "POST" }).catch(() => {}); }
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!reduce) timer = setTimeout(next, 6000);
    view.replaceChildren(el("div", { class: "story-frame" },
      el("div", { class: "story-progress", "aria-hidden": "true" }, g.stories.map((_, i) => el("span", { class: i < si ? "done" : i === si ? "now" : "" }, el("i")))),
      el("div", { class: "story-top" }, avatar(g.user),
        el("div", { class: "who" }, el("div", { class: "t-title2", style: { color: "#fff" }, text: g.is_me ? "내 스토리" : g.user?.username.split("#")[0] }),
          el("div", { class: "t-caption", text: `${timeAgo(s.created_at)} · ${hoursLeft(s.created_at)}` })),
        el("button", { class: "icon-btn", "aria-label": "닫기", onclick: close }, icon("x"))),
      el("div", { class: `story-card ${emoClass(s.main_emotion)}` },
        el("div", {}, emoTag(s.main_emotion, s.main_emotion ? ` ${s.emotions[s.main_emotion]}%` : "")),
        el("p", { class: "diary-body", text: s.content, style: { margin: 0 } }),
        s.image_url ? el("img", { class: "diary-photo", src: s.image_url, alt: "스토리 사진", style: { marginTop: 0 } }) : null),
      el("button", { class: "story-tap prev", "aria-label": "이전 스토리", onclick: prev }),
      el("button", { class: "story-tap next", "aria-label": "다음 스토리", onclick: next }),
      g.is_me ? el("div", { class: "story-foot" }, el("button", { class: "btn", onclick: () => { clearTimeout(timer); openViewers(s.id); } }, icon("eye"), "본 친구 보기")) : null,
    ));
    paintIcons(view);
  }
  draw();
}

// ───────────────────────── 분석 ─────────────────────────
function analysisScreen() {
  const weeklyBox = el("div", { class: "card" }, loading());
  const distBox = el("div", { class: "card" }, loading());

  async function load() {
    try {
      const [w, dist] = await Promise.all([api("/emotions/stats/weekly"), api("/emotions/stats/distribution")]);
      drawWeekly(weeklyBox, w);
      drawDist(distBox, dist);
    } catch (e) { weeklyBox.replaceChildren(failBox(e, load)); distBox.replaceChildren(); paintIcons(weeklyBox); }
  }
  load();

  return el("div", {},
    topbar("감정 분석"),
    el("main", { class: "screen no-plate" },
      el("section", { class: "section" }, el("div", { class: "section-head" }, el("h2", { class: "t-title2", text: "이번 주 감정 흐름" })), weeklyBox),
      el("section", { class: "section" }, el("div", { class: "section-head" }, el("h2", { class: "t-title2", text: "지금까지의 마음" })), distBox),
      el("section", { class: "section" },
        el("p", { class: "notice soft" }, icon("info"),
          el("span", {}, "감정 점수는 KNU 한국어 감성사전으로 단어를 세어 낸 값이라 진단이 아니에요. 힘든 마음이 오래가면 전문가와 이야기해 보세요. 정신건강 상담전화 1577-0199"))),
    ),
  );
}

function drawWeekly(box, data) {
  if (!data.diary_count) { box.replaceChildren(emptyState("chart-line", "이번 주 일기가 없어요", "일기를 쓰면 하루하루의 감정 흐름이 그려져요")); return paintIcons(box); }
  const canvas = el("canvas", { role: "img", "aria-label": "최근 7일 감정 점수 그래프" });
  const labels = data.days.map((d) => { const t = new Date(d + "T00:00:00"); return `${t.getMonth() + 1}/${t.getDate()}`; });
  // 가장 많이 느낀 감정이 무엇인지 한 줄로
  const totals = Object.fromEntries(EMOTION_ORDER.map((e) => [e, data.days.reduce((s, d) => s + (data.weekly[d]?.[e] || 0), 0)]));
  const top = EMOTION_ORDER.reduce((a, b) => (totals[a] >= totals[b] ? a : b));
  box.replaceChildren(
    el("p", { class: "t-body3", style: { margin: "0 0 12px" } }, "이번 주에는 ", el("b", { text: top, style: { color: EMOTIONS[top].color } }), `${top === "분노" ? "를" : "을"} 가장 많이 느꼈어요`),
    el("div", { class: "chart-box" }, canvas),
    el("div", { class: "legend" }, EMOTION_ORDER.map((e) => emoTag(e))));
  paintIcons(box);
  state.charts.push(new Chart(canvas, {
    type: "line",
    data: { labels, datasets: EMOTION_ORDER.map((e) => ({
      label: e, data: data.days.map((d) => data.weekly[d]?.[e] ?? null),
      borderColor: EMOTIONS[e].color, backgroundColor: EMOTIONS[e].color, cubicInterpolationMode: "monotone", spanGaps: true, pointRadius: 3, borderWidth: 2,
    })) },
    options: {
      responsive: true, maintainAspectRatio: false, animation: matchMedia("(prefers-reduced-motion: reduce)").matches ? false : undefined,
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => ` ${c.dataset.label} ${c.parsed.y}%` } } },
      scales: {
        y: { min: 0, max: 100, ticks: { stepSize: 25, color: "#697383", callback: (v) => `${v}%` }, grid: { color: "#e5e8ef" }, border: { display: false } },
        x: { ticks: { color: "#697383" }, grid: { display: false } },
      },
      font: { family: getComputedStyle(document.body).fontFamily },
    },
  }));
}

function drawDist(box, data) {
  if (!data.total) { box.replaceChildren(emptyState("pie-chart", "아직 기록이 없어요")); return paintIcons(box); }
  const canvas = el("canvas", { role: "img", "aria-label": "대표 감정 비율 그래프" });
  const rows = EMOTION_ORDER.filter((e) => data.counts[e]).sort((a, b) => data.counts[b] - data.counts[a]);
  box.replaceChildren(
    el("div", { class: "row", style: { gap: "16px", alignItems: "center" } },
      el("div", { class: "chart-box donut", style: { width: "45%", flex: "none" } }, canvas),
      el("div", { class: "grow bars" }, rows.map((e) => el("div", { class: `row ${emoClass(e)}`, style: { justifyContent: "space-between" } },
        emoTag(e), el("span", { class: "t-body3" }, el("b", { text: String(data.counts[e]) }), `편 · ${data.percent[e]}%`))))),
    el("p", { class: "t-caption muted", text: `일기 ${data.total}편의 대표 감정이에요`, style: { margin: "12px 0 0", fontWeight: 400 } }));
  paintIcons(box);
  state.charts.push(new Chart(canvas, {
    type: "doughnut",
    data: { labels: rows, datasets: [{ data: rows.map((e) => data.counts[e]), backgroundColor: rows.map((e) => EMOTIONS[e].color), borderColor: "#fff", borderWidth: 2 }] },
    options: { responsive: true, maintainAspectRatio: false, cutout: "62%", plugins: { legend: { display: false } } },
  }));
}

// ───────────────────────── 친구 ─────────────────────────
function friendsScreen() {
  const input = el("input", { class: "input", id: "find", placeholder: "닉네임#1234", autocomplete: "off", "aria-label": "친구 찾기" });
  const result = el("div");
  const reqBox = el("div");
  const listBox = el("div", {}, loading());

  async function find(e) {
    e.preventDefault();
    const q = input.value.trim();
    if (!/^.{1,12}#\d{4}$/.test(q)) return result.replaceChildren(el("p", { class: "error-text", text: "닉네임#1234 모양으로 입력해 주세요" }));
    try {
      const p = await api(`/profiles/search?username=${encodeURIComponent(q)}`);
      const b = el("button", { class: "btn btn-sm", onclick: async () => {
        busy(b, true);
        try { const r = await api("/friends/request", { method: "POST", body: { user_id: p.id } }); b.textContent = r.status === "accepted" ? "친구가 됐어요" : "요청 보냄"; load(); }
        catch (ex) { toast(ex.message); busy(b, false); }
      } }, "친구 요청하기");
      result.replaceChildren(el("div", { class: "card person", style: { marginTop: "10px" } }, avatar(p), el("div", { class: "who" }, nameWithTag(p.username)), b));
    } catch (ex) { result.replaceChildren(el("p", { class: "error-text", text: ex.message })); }
  }

  async function load() {
    try {
      const [friends, reqs] = await Promise.all([api("/friends/"), api("/friends/requests")]);
      reqBox.replaceChildren(...(reqs.received.length || reqs.sent.length ? [
        el("div", { class: "section-head" }, el("h2", { class: "t-title2", text: `친구 요청 ${reqs.received.length || ""}`.trim() })),
        el("div", { class: "card divided", style: { padding: "0 16px" } },
          reqs.received.map((r) => el("div", { class: "person" }, avatar(r.from), el("div", { class: "who" }, nameWithTag(r.from?.username), el("div", { class: "t-caption muted", text: "나에게 요청했어요", style: { fontWeight: 400 } })),
            el("div", { class: "actions" },
              el("button", { class: "btn btn-sm", style: { background: "var(--primary)", color: "#fff", borderColor: "var(--primary)" }, onclick: () => act(`/friends/${r.id}/accept`, "POST", "친구가 됐어요") }, "수락하기"),
              el("button", { class: "btn btn-sm", onclick: () => act(`/friends/${r.id}`, "DELETE", "요청을 거절했어요") }, "거절하기")))),
          reqs.sent.map((r) => el("div", { class: "person" }, avatar(r.to), el("div", { class: "who" }, nameWithTag(r.to?.username), el("div", { class: "t-caption muted", text: "수락을 기다리는 중", style: { fontWeight: 400 } })),
            el("button", { class: "btn btn-sm", onclick: () => act(`/friends/${r.id}`, "DELETE", "요청을 취소했어요") }, "취소하기")))),
      ] : []));
      listBox.replaceChildren(
        el("div", { class: "section-head" }, el("h2", { class: "t-title2", text: `친구 ${friends.length}명` })),
        friends.length
          ? el("div", { class: "card divided", style: { padding: "0 16px" } }, friends.map((f) => el("div", { class: "person" }, avatar(f.friend), el("div", { class: "who" }, nameWithTag(f.friend.username)),
              el("button", { class: "icon-btn", "aria-label": `${f.friend.username} 친구 끊기`, onclick: async () => {
                if (await confirmSheet({ title: "친구를 끊을까요?", message: `${f.friend.username.split("#")[0]}님과 서로의 스토리를 더 볼 수 없어요`, ok: "끊기", danger: true })) act(`/friends/${f.id}`, "DELETE", "친구를 끊었어요");
              } }, icon("user-minus")))))
          : emptyState("users", "아직 친구가 없어요", "위에서 닉네임#번호로 친구를 찾아보세요"));
      paintIcons(reqBox); paintIcons(listBox);
    } catch (e) { listBox.replaceChildren(failBox(e, load)); paintIcons(listBox); }
  }
  async function act(path, method, done) {
    try { await api(path, { method }); toast(done); load(); } catch (e) { toast(e.message); }
  }
  load();

  return el("div", {},
    topbar("친구"),
    el("main", { class: "screen no-plate" },
      el("section", { class: "section" },
        el("form", { class: "row", onsubmit: find }, el("div", { class: "grow" }, input), el("button", { class: "btn", type: "submit" }, icon("search"), "찾기")),
        el("p", { class: "hint", text: `내 이름: ${state.me.username}`, style: { margin: "8px 4px 0" } }),
        result),
      el("section", { class: "section" }, reqBox),
      el("section", { class: "section" }, listBox),
    ),
  );
}

// ───────────────────────── 그룹 ─────────────────────────
function groupsScreen() {
  const listBox = el("div", { class: "list" }, el("div", { class: "skeleton" }));
  async function load() {
    try {
      const groups = await api("/groups/");
      state.groups = groups;
      listBox.replaceChildren(...(groups.length
        ? groups.map((g) => el("button", { class: "card card-press group-card", onclick: () => openGroup(g.id, load) },
            el("span", { class: "gicon" }, icon("book-open")),
            el("span", { class: "info" }, el("span", { class: "t-title2", text: g.name, style: { display: "block" } }),
              el("span", { class: "t-caption muted", text: `멤버 ${g.member_count}명${g.my_role === "admin" ? " · 관리자" : ""}`, style: { fontWeight: 400 } })),
            icon("chevron-right", { class: "chev" })))
        : [emptyState("book-open", "함께 쓰는 일기장이 없어요", "동기·가족과 그룹을 만들고 일기를 나눠 보세요")]));
      paintIcons(listBox);
    } catch (e) { listBox.replaceChildren(failBox(e, load)); paintIcons(listBox); }
  }
  load();
  return el("div", {},
    topbar("그룹 일기장"),
    el("main", { class: "screen" }, listBox),
    el("div", { class: "plate" }, el("button", { class: "btn btn-main", onclick: () => createGroup(load) }, icon("plus"), "그룹 만들기")),
  );
}

function createGroup(onDone) {
  const name = el("input", { class: "input", id: "gname", maxlength: 30, placeholder: "예: 컴공 동기방" });
  const desc = el("input", { class: "input", id: "gdesc", maxlength: 200, placeholder: "어떤 그룹인지 한 줄로 (선택)" });
  const btn = el("button", { class: "btn btn-main", type: "submit" }, "만들기");
  const s = openSheet({
    title: "그룹 만들기",
    body: el("form", { onsubmit: async (e) => {
      e.preventDefault();
      if (!name.value.trim()) return name.focus();
      busy(btn, true);
      try { await api("/groups/", { method: "POST", body: { name: name.value.trim(), description: desc.value.trim() || null } }); s.close(); toast("그룹을 만들었어요"); onDone(); }
      catch (ex) { toast(ex.message); busy(btn, false); }
    } },
      el("div", { class: "field" }, el("label", { for: "gname", text: "그룹 이름" }), name),
      el("div", { class: "field" }, el("label", { for: "gdesc", text: "소개" }), desc),
      el("div", { class: "sheet-actions" }, btn)),
  });
}

async function openGroup(id, onChange) {
  const body = el("div", {}, loading());
  const s = openSheet({ title: "그룹", body, label: "그룹 자세히" });
  async function load() {
    try {
      const g = await api(`/groups/${id}`);
      const head = s.sheet.querySelector(".sheet-head .t-title1");
      if (head) head.textContent = g.name;
      const isAdmin = g.my_role === "admin";
      body.replaceChildren(
        g.description ? el("p", { class: "muted", text: g.description, style: { marginTop: 0 } }) : null,
        el("div", { class: "section" },
          el("div", { class: "section-head" }, el("h3", { class: "t-title2", text: `멤버 ${g.members.length}명` }),
            isAdmin ? el("button", { class: "btn btn-sm", onclick: () => inviteFriends(g, load) }, icon("user-plus"), "초대하기") : null),
          el("div", { class: "card divided", style: { padding: "0 16px" } }, g.members.map((m) => el("div", { class: "person" }, avatar(m.user),
            el("div", { class: "who" }, nameWithTag(m.user?.username), el("div", { class: "t-caption muted", text: m.role === "admin" ? "관리자" : m.is_me ? "나" : "멤버", style: { fontWeight: 400 } })),
            isAdmin && !m.is_me ? el("button", { class: "btn btn-sm btn-danger", onclick: async () => {
              if (!(await confirmSheet({ title: "이 멤버를 내보낼까요?", message: "내보낸 멤버가 공유한 일기도 그룹에서 내려가요", ok: "내보내기", danger: true }))) return;
              try { await api(`/groups/${id}/members/${m.user.id}`, { method: "DELETE" }); toast("내보냈어요"); load(); } catch (e) { toast(e.message); }
            } }, "내보내기") : null)))),
        el("div", { class: "section" },
          el("div", { class: "section-head" }, el("h3", { class: "t-title2", text: "그룹 일기" })),
          g.feed.length
            ? el("div", { class: "list" }, g.feed.map((d) => {
                const card = diaryCard(d, () => openDiary(d.id, load), { author: true });
                const canUnshare = d.user_id === state.me.id || isAdmin;
                return canUnshare ? el("div", {}, card, el("div", { class: "row", style: { justifyContent: "flex-end", marginTop: "4px" } },
                  el("button", { class: "btn btn-sm btn-ghost", onclick: async () => {
                    try { await api(`/groups/${id}/diaries/${d.id}`, { method: "DELETE" }); toast("그룹에서 내렸어요"); load(); } catch (e) { toast(e.message); }
                  } }, icon("eye-off"), "그룹에서 내리기"))) : card;
              }))
            : el("div", { class: "card" }, emptyState("notebook-pen", "아직 공유된 일기가 없어요", "일기를 쓸 때 이 그룹을 고르거나, 내 일기에서 공유해 보세요"))),
        el("div", { class: "sheet-actions" },
          isAdmin
            ? el("button", { class: "btn btn-block btn-danger", onclick: async () => {
                if (!(await confirmSheet({ title: "그룹을 삭제할까요?", message: "멤버와 공유 기록이 모두 사라져요. 각자의 일기는 남아요", ok: "삭제하기", danger: true }))) return;
                try { await api(`/groups/${id}`, { method: "DELETE" }); s.close(); toast("그룹을 삭제했어요"); onChange(); } catch (e) { toast(e.message); }
              } }, icon("trash-2"), "그룹 삭제하기")
            : el("button", { class: "btn btn-block btn-danger", onclick: async () => {
                if (!(await confirmSheet({ title: "그룹에서 나갈까요?", message: "내가 공유한 일기도 그룹에서 내려가요", ok: "나가기", danger: true }))) return;
                try { await api(`/groups/${id}/leave`, { method: "DELETE" }); s.close(); toast("그룹에서 나왔어요"); onChange(); } catch (e) { toast(e.message); }
              } }, icon("log-out"), "그룹 나가기")),
      );
      paintIcons(body);
    } catch (e) { body.replaceChildren(failBox(e, load)); paintIcons(body); }
  }
  load();
}

async function inviteFriends(group, onDone) {
  const body = el("div", {}, loading());
  openSheet({ title: "친구 초대하기", body });
  try {
    const friends = await api("/friends/");
    const inGroup = new Set(group.members.map((m) => m.user?.id));
    const left = friends.filter((f) => !inGroup.has(f.friend.id));
    body.replaceChildren(left.length
      ? el("div", { class: "divided" }, left.map((f) => {
          const b = el("button", { class: "btn btn-sm", onclick: async () => {
            busy(b, true);
            try { await api(`/groups/${group.id}/invite`, { method: "POST", body: { user_id: f.friend.id } }); b.textContent = "초대했어요"; onDone(); } catch (e) { toast(e.message); busy(b, false); }
          } }, "초대하기");
          return el("div", { class: "person" }, avatar(f.friend), el("div", { class: "who" }, nameWithTag(f.friend.username)), b);
        }))
      : emptyState("users", "초대할 친구가 없어요", "친구 탭에서 먼저 친구를 맺어 주세요"));
  } catch (e) { body.replaceChildren(failBox(e, () => inviteFriends(group, onDone))); }
  paintIcons(body);
}

// ───────────────────────── 나 ─────────────────────────
function meScreen() {
  const fileInput = el("input", { type: "file", accept: "image/png,image/jpeg,image/gif,image/webp", hidden: true, onchange: async () => {
    const f = fileInput.files[0];
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) return toast("사진은 5MB까지 올릴 수 있어요");
    try {
      const form = new FormData(); form.append("file", f);
      const { image_url } = await api("/upload/image?kind=avatar", { method: "POST", form });
      state.me = await api("/profiles/me", { method: "PATCH", body: { avatar_url: image_url } });
      toast("프로필 사진을 바꿨어요"); go("me");
    } catch (e) { toast(e.message); }
  } });
  return el("div", {},
    topbar("나"),
    el("main", { class: "screen no-plate" },
      el("section", { class: "section card", style: { textAlign: "center", padding: "24px 16px" } },
        el("button", { class: "icon-btn", style: { width: "auto", height: "auto", margin: "0 auto 12px", display: "block", position: "relative" }, "aria-label": "프로필 사진 바꾸기", onclick: () => fileInput.click() },
          avatar(state.me, "avatar-lg"),
          el("span", { class: "plus", style: { position: "absolute", right: 0, bottom: 0, width: "28px", height: "28px", borderRadius: "50%", background: "var(--primary)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", border: "2px solid #fff" } }, icon("camera", { style: "width:14px;height:14px" }))),
        fileInput,
        el("p", { class: "t-title1", style: { margin: 0 } }, nameWithTag(state.me.username)),
        el("p", { class: "t-caption muted", text: "친구는 이 이름으로 나를 찾아요", style: { margin: "4px 0 0", fontWeight: 400 } })),
      el("section", { class: "section card menu" },
        el("button", { class: "menu-item", onclick: changeNick }, icon("pencil"), el("span", { text: "닉네임 바꾸기" }), icon("chevron-right")),
        el("button", { class: "menu-item", onclick: () => { navigator.clipboard?.writeText(state.me.username); toast("내 이름을 복사했어요"); } }, icon("copy"), el("span", { text: "내 이름 복사하기" }), icon("chevron-right")),
      ),
      el("section", { class: "section card menu" },
        el("button", { class: "menu-item danger", onclick: async () => {
          if (await confirmSheet({ title: "로그아웃할까요?", ok: "로그아웃" })) { await auth.signOut(); state.me = null; state.tab = "home"; showAuth(); }
        } }, icon("log-out"), el("span", { text: "로그아웃" }))),
      el("p", { class: "t-caption muted", text: "감정 분석: KNU 한국어 감성사전 (군산대학교)", style: { textAlign: "center", fontWeight: 400, marginTop: "24px" } }),
    ),
  );
}

function changeNick() {
  const input = el("input", { class: "input", id: "newnick", maxlength: 12, value: state.me.username.split("#")[0] });
  const btn = el("button", { class: "btn btn-main", type: "submit" }, "바꾸기");
  const s = openSheet({
    title: "닉네임 바꾸기",
    body: el("form", { onsubmit: async (e) => {
      e.preventDefault();
      busy(btn, true);
      try { state.me = await api("/profiles/me", { method: "PATCH", body: { nickname: input.value.trim() } }); s.close(); toast(`이제 ${state.me.username}이에요`); go("me"); }
      catch (ex) { toast(ex.message); busy(btn, false); }
    } },
      el("div", { class: "field" }, el("label", { for: "newnick", text: "새 닉네임" }), input,
        el("p", { class: "hint", text: "바꾸면 #번호도 새로 정해져요. 친구 관계는 그대로예요", style: { margin: 0 } })),
      el("div", { class: "sheet-actions" }, btn)),
  });
}

start();
