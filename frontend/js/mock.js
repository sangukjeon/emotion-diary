// 둘러보기 모드: Supabase 설정이 없거나 주소에 ?demo가 있으면 서버 없이 예시 데이터로 화면을 보여 준다.
// 브라우저 메모리에만 있고 새로 고치면 처음으로 돌아간다. 감정 분석은 아주 단순한 흉내다.

const uid = () => crypto.randomUUID();
const hoursAgo = (h) => new Date(Date.now() - h * 3600e3).toISOString();
const ME = "00000000-0000-4000-8000-000000000001";

const CUES = {
  기쁨: ["행복", "즐거", "신나", "좋았", "웃", "뿌듯", "설레"],
  평온: ["편안", "여유", "산책", "차분", "포근", "쉬"],
  슬픔: ["슬", "우울", "외로", "눈물", "속상", "지쳤", "힘들"],
  분노: ["화나", "짜증", "답답", "억울", "열받"],
  불안: ["불안", "걱정", "긴장", "초조"],
};
function analyze(text) {
  const raw = { 기쁨: 0, 슬픔: 0, 분노: 0, 평온: 1, 불안: 0 };
  // 실제 서버는 KNU 감성사전으로 분석해요. 여기는 화면 둘러보기용 흉내예요.
  for (const [e, words] of Object.entries(CUES)) for (const w of words) if (text.includes(w)) raw[e] += 3;
  const total = Object.values(raw).reduce((a, b) => a + b, 0);
  const scores = Object.fromEntries(Object.entries(raw).map(([e, v]) => [e, Math.round((v * 100) / total)]));
  const top = Object.keys(scores).reduce((a, b) => (scores[a] >= scores[b] ? a : b));
  scores[top] += 100 - Object.values(scores).reduce((a, b) => a + b, 0);
  return scores;
}

export function createMockApi() {
  let signedIn = true;
  const people = {
    [ME]: { id: ME, username: "상욱#2417", avatar_url: null },
    a: { id: "a", username: "하늘#1093", avatar_url: null },
    b: { id: "b", username: "민트초코#5520", avatar_url: null },
    c: { id: "c", username: "도토리#8841", avatar_url: null },
    d: { id: "d", username: "새벽#3307", avatar_url: null },
  };
  const diaries = [];
  const add = (user_id, content, h, visibility = "private", image_url = null) => {
    const d = { id: uid(), user_id, content, image_url, visibility, created_at: hoursAgo(h) };
    d.emotions = analyze(content);
    diaries.push(d);
    return d;
  };
  add(ME, "오늘은 오랜만에 친구들이랑 한강에서 놀았다. 바람도 좋고 너무 행복했다.", 3, "friends");
  add(ME, "과제 마감이 내일인데 아직 반도 못 했다. 걱정되고 긴장된다.", 27);
  add(ME, "퇴근길에 산책하면서 노래 들으니까 마음이 편안해졌다. 여유로운 저녁.", 50);
  add(ME, "팀플 조원이 또 연락이 안 된다. 진짜 답답하고 짜증난다.", 75);
  add(ME, "혼자 밥 먹다가 괜히 외롭고 속상했다.", 100);
  add(ME, "시험 끝! 생각보다 잘 봐서 뿌듯하고 신난다.", 125);
  add(ME, "주말 내내 집에서 쉬었다. 차분하고 포근한 하루.", 150);
  add("a", "내일 발표라서 너무 긴장된다. 잘할 수 있겠지?", 2, "friends");
  add("b", "새로 산 책이 너무 재밌어서 밤새 읽었다. 행복해", 6, "friends");
  add("b", "카페 창가에 앉아서 비 오는 거 보니까 마음이 차분해진다.", 1, "friends");
  add("c", "오늘 하루 너무 지쳤다. 그냥 푹 자고 싶다.", 10, "friends");

  const friends = [{ id: uid(), peer: "a" }, { id: uid(), peer: "b" }, { id: uid(), peer: "c" }];
  const received = [{ id: uid(), from: "d" }];
  const sent = [];
  const views = new Set();
  const viewersOf = { [diaries[0].id]: [{ user: people.a, viewed_at: hoursAgo(2) }, { user: people.b, viewed_at: hoursAgo(1) }] };
  const groups = [{ id: uid(), name: "컴공 동기방", description: "시험 기간 버티기", created_at: hoursAgo(300), members: [[ME, "admin"], ["a", "member"], ["b", "member"]], diaries: [] }];
  groups[0].diaries.push({ id: diaries[7].id, posted_at: hoursAgo(2) }, { id: diaries[0].id, posted_at: hoursAgo(3) });

  const withEmo = (d, author = false) => {
    const main = Object.keys(d.emotions).reduce((a, b) => (d.emotions[a] >= d.emotions[b] ? a : b));
    const out = { ...d, main_emotion: main };
    if (author) out.author = people[d.user_id];
    return out;
  };
  const err = (status, message) => { const e = new Error(message); e.status = status; throw e; };
  const friendIds = () => friends.map((f) => f.peer);
  const isStory = (d) => d.visibility === "friends" && Date.now() - new Date(d.created_at) < 24 * 3600e3;
  const wait = () => new Promise((r) => setTimeout(r, 150));

  async function request(path, { method, body, form }) {
    await wait();
    const [p] = path.split("?");
    const parts = p.split("/").filter(Boolean);
    const q = new URLSearchParams(path.split("?")[1] || "");

    if (p === "/profiles/me" && method === "GET") return people[ME];
    if (p === "/profiles/me" && method === "PATCH") {
      if (body.nickname) people[ME].username = `${body.nickname}#${Math.floor(1000 + Math.random() * 9000)}`;
      if (body.avatar_url) people[ME].avatar_url = body.avatar_url;
      return people[ME];
    }
    if (p === "/profiles/search") {
      const name = q.get("username");
      if (!/^.{1,12}#\d{4}$/.test(name || "")) err(422, "닉네임#1234 모양으로 입력해 주세요");
      const hit = Object.values(people).find((x) => x.username === name && x.id !== ME);
      return hit || err(404, "사용자를 찾을 수 없어요 (둘러보기: 새벽#3307을 찾아보세요)");
    }

    if (p === "/diaries/" && method === "GET") return diaries.filter((d) => d.user_id === ME).sort((a, b) => b.created_at.localeCompare(a.created_at)).map((d) => withEmo(d));
    if (p === "/diaries/" && method === "POST") {
      const d = add(ME, body.content, 0, body.visibility, body.image_url);
      for (const gid of body.group_ids || []) groups.find((g) => g.id === gid)?.diaries.unshift({ id: d.id, posted_at: d.created_at });
      return { ...withEmo(d), matched_words: 3 };
    }
    if (p === "/diaries/stories") {
      const ids = [...friendIds(), ME];
      const map = new Map();
      for (const d of diaries.filter((x) => ids.includes(x.user_id) && isStory(x)).sort((a, b) => a.created_at.localeCompare(b.created_at))) {
        const g = map.get(d.user_id) || { user: people[d.user_id], is_me: d.user_id === ME, stories: [] };
        g.stories.push({ ...withEmo(d), is_read: d.user_id === ME || views.has(d.id) });
        map.set(d.user_id, g);
      }
      return [...map.values()].map((g) => ({ ...g, has_unread: g.stories.some((s) => !s.is_read) }))
        .sort((a, b) => (b.is_me - a.is_me) || (b.has_unread - a.has_unread));
    }
    if (parts[0] === "diaries" && parts[1]) {
      const d = diaries.find((x) => x.id === parts[1]) || err(404, "일기를 찾을 수 없어요");
      if (parts[2] === "view") { views.add(d.id); return null; }
      if (parts[2] === "viewers") return viewersOf[d.id] || [];
      if (method === "DELETE") { diaries.splice(diaries.indexOf(d), 1); groups.forEach((g) => (g.diaries = g.diaries.filter((x) => x.id !== d.id))); return null; }
      return withEmo(d, true);
    }

    if (p === "/emotions/stats/weekly") {
      const days = [...Array(7)].map((_, i) => { const t = new Date(); t.setDate(t.getDate() - 6 + i); return t.toLocaleDateString("sv-SE"); });
      const weekly = Object.fromEntries(days.map((day) => {
        const list = diaries.filter((d) => d.user_id === ME && new Date(d.created_at).toLocaleDateString("sv-SE") === day);
        if (!list.length) return [day, null];
        const avg = {};
        for (const e of ["기쁨", "슬픔", "분노", "평온", "불안"]) avg[e] = Math.round(list.reduce((s, d) => s + d.emotions[e], 0) / list.length);
        return [day, avg];
      }));
      return { days, weekly, diary_count: diaries.filter((d) => d.user_id === ME).length };
    }
    if (p === "/emotions/stats/distribution") {
      const counts = { 기쁨: 0, 슬픔: 0, 분노: 0, 평온: 0, 불안: 0 };
      diaries.filter((d) => d.user_id === ME).forEach((d) => counts[withEmo(d).main_emotion]++);
      const total = Object.values(counts).reduce((a, b) => a + b, 0);
      return { counts, total, percent: Object.fromEntries(Object.entries(counts).map(([k, v]) => [k, total ? Math.round((v * 100) / total) : 0])) };
    }

    if (p === "/friends/" && method === "GET") return friends.map((f) => ({ id: f.id, friend: people[f.peer] }));
    if (p === "/friends/requests") return { received: received.map((r) => ({ id: r.id, from: people[r.from] })), sent: sent.map((r) => ({ id: r.id, to: people[r.to] })) };
    if (p === "/friends/request") {
      if (friendIds().includes(body.user_id)) err(409, "이미 친구예요");
      const r = received.find((x) => x.from === body.user_id);
      if (r) { received.splice(received.indexOf(r), 1); friends.push({ id: r.id, peer: r.from }); return { status: "accepted" }; }
      sent.push({ id: uid(), to: body.user_id }); return { status: "pending" };
    }
    if (parts[0] === "friends" && parts[2] === "accept") {
      const r = received.find((x) => x.id === parts[1]);
      received.splice(received.indexOf(r), 1); friends.push({ id: r.id, peer: r.from }); return { status: "accepted" };
    }
    if (parts[0] === "friends" && method === "DELETE") {
      for (const list of [friends, received, sent]) { const i = list.findIndex((x) => x.id === parts[1]); if (i >= 0) list.splice(i, 1); }
      return null;
    }

    const groupOut = (g) => ({ id: g.id, name: g.name, description: g.description, created_at: g.created_at, my_role: g.members.find((m) => m[0] === ME)?.[1], member_count: g.members.length });
    if (p === "/groups/" && method === "GET") return groups.filter((g) => g.members.some((m) => m[0] === ME)).map(groupOut);
    if (p === "/groups/" && method === "POST") {
      const g = { id: uid(), name: body.name, description: body.description, created_at: new Date().toISOString(), members: [[ME, "admin"]], diaries: [] };
      groups.unshift(g); return groupOut(g);
    }
    if (parts[0] === "groups" && parts[1]) {
      const g = groups.find((x) => x.id === parts[1]) || err(404, "그룹을 찾을 수 없어요");
      if (parts.length === 2 && method === "GET") {
        return { ...groupOut(g), members: g.members.map(([id, role]) => ({ user: people[id], role, is_me: id === ME })),
          feed: g.diaries.map((x) => { const d = diaries.find((y) => y.id === x.id); return d && { ...withEmo(d, true), posted_at: x.posted_at }; }).filter(Boolean) };
      }
      if (parts.length === 2 && method === "DELETE") { groups.splice(groups.indexOf(g), 1); return null; }
      if (parts[2] === "leave") { g.members = g.members.filter((m) => m[0] !== ME); return null; }
      if (parts[2] === "invite") { g.members.push([body.user_id, "member"]); return { ok: true }; }
      if (parts[2] === "members") { g.members = g.members.filter((m) => m[0] !== parts[3]); return null; }
      if (parts[2] === "diaries") {
        if (method === "POST") { if (!g.diaries.some((x) => x.id === parts[3])) g.diaries.unshift({ id: parts[3], posted_at: new Date().toISOString() }); return { ok: true }; }
        g.diaries = g.diaries.filter((x) => x.id !== parts[3]); return null;
      }
    }

    if (p === "/upload/image") return { image_url: URL.createObjectURL(form.get("file")) };
    err(404, "둘러보기 모드에서는 아직 안 되는 기능이에요");
  }

  return {
    request,
    session: async () => (signedIn ? { demo: true } : null),
    signIn: async () => { signedIn = true; },
    signOut: async () => { signedIn = false; },
  };
}
