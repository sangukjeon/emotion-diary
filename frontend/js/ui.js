// 화면 부품. 사용자가 쓴 글은 항상 textContent로 넣는다 (innerHTML 금지 → XSS 방지).

export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else if (key.startsWith("on") && typeof value === "function") node.addEventListener(key.slice(2), value);
    else if (key === "style" && typeof value === "object") Object.assign(node.style, value);
    else node.setAttribute(key, value === true ? "" : value);
  }
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

// Lucide 아이콘 (이모지는 쓰지 않는다)
export function icon(name, extra = {}) {
  const i = el("i", { "data-lucide": name, "aria-hidden": "true", ...extra });
  return i;
}
export function paintIcons(root = document) {
  if (window.lucide) window.lucide.createIcons({ root, attrs: { "stroke-width": 2 } });
}

export const EMOTIONS = {
  기쁨: { key: "joy", icon: "sun", color: "#d99a00" },
  슬픔: { key: "sad", icon: "cloud-rain", color: "#2d8cd6" },
  분노: { key: "anger", icon: "flame", color: "#f07800" },
  평온: { key: "calm", icon: "leaf", color: "#4c9a1a" },
  불안: { key: "anx", icon: "wind", color: "#7c6be0" },
};
export const EMOTION_ORDER = ["기쁨", "평온", "슬픔", "불안", "분노"];

export function emoClass(label) {
  return `emo-${(EMOTIONS[label] || EMOTIONS.평온).key}`;
}
export function emoTag(label, extra = "") {
  if (!label) return el("span", { class: "tag", text: "분석 전" });
  return el("span", { class: `tag emo-tag ${emoClass(label)}` }, icon(EMOTIONS[label].icon), label + extra);
}
export function emoIcon(label) {
  return el("span", { class: `emo-icon ${emoClass(label)}` }, icon(EMOTIONS[label]?.icon || "leaf"));
}

export function emotionBars(scores = {}) {
  const box = el("div", { class: "bars" });
  for (const label of EMOTION_ORDER) {
    const v = scores[label] ?? 0;
    const fill = el("div", { class: "bar-fill" });
    box.append(el("div", { class: `bar-row ${emoClass(label)}`, role: "img", "aria-label": `${label} ${v}퍼센트` },
      el("span", { class: "label" }, icon(EMOTIONS[label].icon), label),
      el("div", { class: "bar-track" }, fill),
      el("span", { class: "num" }, String(v), el("small", { text: "%" })),
    ));
    requestAnimationFrame(() => requestAnimationFrame(() => { fill.style.width = `${v}%`; }));
  }
  return box;
}

export function avatar(profile, cls = "") {
  const name = profile?.username || "?";
  const box = el("span", { class: `avatar ${cls}`, "aria-hidden": "true" });
  if (profile?.avatar_url) box.append(el("img", { src: profile.avatar_url, alt: "" }));
  else box.textContent = name.slice(0, 1);
  return box;
}
export function nameWithTag(username = "") {
  const [nick, tag] = username.split("#");
  return el("span", { class: "name" }, nick, tag ? el("span", { class: "tagnum", text: `#${tag}` }) : null);
}

// 날짜·시간
export function dateLabel(iso) {
  const d = new Date(iso);
  const today = new Date();
  const yest = new Date(); yest.setDate(today.getDate() - 1);
  const same = (a, b) => a.toDateString() === b.toDateString();
  const time = d.toLocaleTimeString("ko-KR", { hour: "numeric", minute: "2-digit" });
  if (same(d, today)) return `오늘 ${time}`;
  if (same(d, yest)) return `어제 ${time}`;
  return d.toLocaleDateString("ko-KR", { month: "long", day: "numeric", weekday: "short" });
}
export function timeAgo(iso) {
  const s = Math.floor((Date.now() - new Date(iso)) / 1000);
  if (s < 60) return "방금";
  if (s < 3600) return `${Math.floor(s / 60)}분 전`;
  if (s < 86400) return `${Math.floor(s / 3600)}시간 전`;
  return `${Math.floor(s / 86400)}일 전`;
}
export function hoursLeft(iso) {
  const ms = new Date(iso).getTime() + 24 * 3600 * 1000 - Date.now();
  const h = Math.max(0, Math.floor(ms / 3600000));
  return h >= 1 ? `${h}시간 남음` : `${Math.max(1, Math.floor(ms / 60000))}분 남음`;
}

// 알림
let toastTimer;
export function toast(message) {
  document.querySelector(".toast")?.remove();
  const t = el("div", { class: "toast", role: "status", text: message });
  document.body.append(t);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.remove(), 2600);
}

// 하단 시트
export function openSheet({ title, body, onClose, label }) {
  const prevFocus = document.activeElement;
  const closeBtn = el("button", { class: "icon-btn", "aria-label": "닫기", onclick: () => close() }, icon("x"));
  const sheet = el("div", { class: "sheet", role: "dialog", "aria-modal": "true", "aria-label": label || title },
    el("div", { class: "handle" }),
    title ? el("div", { class: "sheet-head" }, el("h2", { class: "t-title1", text: title }), closeBtn) : null,
    body,
  );
  const dim = el("div", { class: "sheet-dim", onclick: (e) => { if (e.target === dim) close(); } }, sheet);
  const onKey = (e) => { if (e.key === "Escape") close(); };
  function close() {
    dim.remove();
    document.removeEventListener("keydown", onKey);
    onClose?.();
    prevFocus?.focus?.();
  }
  document.addEventListener("keydown", onKey);
  document.body.append(dim);
  paintIcons(dim);
  (sheet.querySelector("textarea, input, button:not(.icon-btn)") || closeBtn).focus();
  return { close, sheet };
}

export function confirmSheet({ title, message, ok = "확인하기", danger = false }) {
  return new Promise((resolve) => {
    let answered = false;
    const s = openSheet({
      title,
      onClose: () => { if (!answered) resolve(false); },
      body: el("div", {},
        message ? el("p", { class: "muted", text: message, style: { margin: 0 } }) : null,
        el("div", { class: "sheet-actions two" },
          el("button", { class: "btn", onclick: () => s.close() }, "취소하기"),
          el("button", {
            class: `btn ${danger ? "btn-danger" : "btn-main"}`, style: danger ? {} : { height: "48px", fontSize: "16px" },
            onclick: () => { answered = true; resolve(true); s.close(); },
          }, ok),
        ),
      ),
    });
  });
}

export function emptyState(iconName, title, text) {
  return el("div", { class: "empty" },
    el("div", { class: "empty-icon" }, icon(iconName)),
    el("p", { class: "t-title2", text: title }),
    text ? el("p", { class: "t-body3", text, style: { margin: 0 } }) : null,
  );
}

export function busy(button, on, label) {
  if (on) { button.dataset.label = button.textContent; button.disabled = true; button.textContent = label || "잠시만요"; }
  else { button.disabled = false; button.textContent = button.dataset.label || button.textContent; }
}
