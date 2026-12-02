/* =========================================================
   正式版資料層：接 Supabase
   - 在正式網址（*.github.io）自動切到 Supabase；Claude 上的預覽頁面照舊用瀏覽器裡的範例資料
   - 開頁時把「這個人有權限看的資料」全部讀進 Store（權限由資料庫的 RLS 決定），頁面照舊同步讀 Store
   - 頁面改資料後呼叫 Store.save()：這裡比對上次同步的內容，只把改過的欄位送回資料庫
   - 報名、申請等動作走資料庫函式（rpc），做完重新讀相關資料
   ========================================================= */

const Backend = (function () {
  const SUPABASE_URL = "https://atmnhnndhzpeseapbkxc.supabase.co";
  const SUPABASE_KEY = "sb_publishable_83XZ7qPl6ttUPTjMCbgFiw_QrhK8Bpa";   // 公開金鑰（publishable／anon），可以放在網頁上
  const SDK = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2";
  const live = /\.github\.io$/i.test(location.hostname) || /[?&]live=1\b/.test(location.search);

  let client = null, session = null, profileMissing = false;
  const seatMap = {};   // 場次剩餘名額（一般人看不到別人的報名，名額用 seat_counts 查）

  /* ---------- 時間換算：資料庫存 UTC，網頁用台灣時間字串 ---------- */
  const tw = iso => {   // → "YYYY-MM-DDTHH:MM"（00:00 就只留日期）
    if (!iso) return "";
    const s = new Date(new Date(iso).getTime() + 8 * 3600e3).toISOString().slice(0, 16);
    return s.endsWith("T00:00") ? s.slice(0, 10) : s;
  };
  const tz = (s, endOfDay = false) => {   // 台灣時間字串 → 帶時區的時間
    if (!s) return null;
    if (s.length === 10) return `${s}T${endOfDay ? "23:59:59" : "00:00:00"}+08:00`;
    return `${s.length === 16 ? `${s}:00` : s}+08:00`;
  };
  const wall = t => t ? String(t).replace("T", " ").slice(0, 16) : "";   // timestamp（不帶時區）→ "YYYY-MM-DD HH:MM"
  const dot = d => d ? String(d).slice(0, 10).replace(/-/g, ".") : "";     // 2026-11-20 → 2026.11.20
  const dash = d => d ? String(d).slice(0, 10).replace(/\./g, "-") : null;
  const isUuid = v => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v || ""));
  const text = b => Array.isArray(b) ? b.join("\n") : (b || "");

  /* ---------- 每張表：資料庫欄位 ↔ 網頁物件 ---------- */
  const MAP = {
    users: { table: "profiles",
      from: r => ({ id: r.id, name: r.name || "", sid: r.sid || "", dept: r.dept || "", email: r.email || "", role: r.role, staffTitle: r.staff_title || "",
        feePaid: !!r.fee_paid, feeStatus: r.fee_status || "unpaid", feeLast5: r.fee_last5 || "", feeTransferAt: wall(r.fee_transfer_at), joined: dot(r.created_at) }),
      to: u => ({ id: u.id, name: u.name || "", sid: u.sid || null, dept: u.dept || "", email: u.email || "", role: u.role, staff_title: u.staffTitle || null,
        fee_paid: !!u.feePaid, fee_status: u.feeStatus || "unpaid", fee_last5: u.feeLast5 || null, fee_transfer_at: u.feeTransferAt || null }) },
    registrations: { table: "registrations",
      from: r => ({ id: r.id, classId: r.class_id, sessionId: r.session_id, userId: r.user_id, name: r.name || "", sid: r.sid || "", dept: r.dept || "", email: r.email || "",
        kind: r.kind, friends: r.friends || "", last5: r.last5 || "", transferAt: wall(r.transfer_at), fee: r.fee, status: r.status, group: r.grp || "",
        cancelReason: r.cancel_reason || "", requestId: r.request_id, createdAt: r.created_at, paidAt: r.paid_at }),
      to: r => ({ id: r.id, class_id: r.classId, session_id: r.sessionId, user_id: r.userId || null, name: r.name || "", sid: r.sid || "", dept: r.dept || "", email: r.email || "",
        kind: r.kind, friends: r.friends || "", last5: r.last5 || null, transfer_at: r.transferAt || null, fee: +r.fee || 0, status: r.status, grp: r.group === "" || r.group == null ? null : String(r.group),
        cancel_reason: r.cancelReason || null }) },
    waitlist: { table: "waitlist",
      from: r => ({ id: r.id, classId: r.class_id, sessionId: r.session_id, userId: r.user_id, status: r.status, createdAt: r.created_at }),
      to: r => ({ id: r.id, class_id: r.classId, session_id: r.sessionId, user_id: r.userId, status: r.status }) },
    lottery: { table: "lottery_entries",
      from: r => ({ id: r.id, classId: r.class_id, sessionId: r.session_id, userId: r.user_id, result: r.result, requestId: r.request_id, createdAt: r.created_at }),
      to: r => ({ id: r.id, class_id: r.classId, session_id: r.sessionId, user_id: r.userId, result: r.result }) },
    applications: { table: "applications",
      from: r => ({ id: r.id, roundId: r.round_id, userId: r.user_id, name: r.name || "", sid: r.sid || "", dept: r.dept || "", email: r.email || "", phone: r.phone || "",
        answers: r.answers || {}, result: r.result, createdAt: r.created_at }),
      to: r => ({ id: r.id, round_id: r.roundId, user_id: r.userId || null, name: r.name, sid: r.sid, dept: r.dept, email: r.email, phone: r.phone, answers: r.answers || {}, result: r.result || null }) },
    decisions: { table: "application_decisions", key: r => `${r.roundId}|${String(r.sid).toUpperCase()}`, match: r => ({ round_id: r.roundId, sid: String(r.sid).toUpperCase() }),
      from: r => ({ id: `${r.round_id}|${r.sid}`, roundId: r.round_id, sid: r.sid, decision: r.decision, demoted: !!r.demoted }),
      to: r => ({ round_id: r.roundId, sid: String(r.sid).toUpperCase(), decision: r.decision, demoted: !!r.demoted }) },
    news: { table: "news",
      from: r => ({ id: r.id, date: dot(r.date), type: r.type || "notice", title: r.title || "", body: r.body || "", media: r.media || [] }),
      to: n => ({ id: n.id, date: dash(n.date), type: n.type || "notice", title: n.title || "", body: text(n.body), media: n.media || [] }) },
    blog: { table: "blog",
      from: r => ({ id: r.id, date: dot(r.date), author: r.author || "", title: r.title || "", body: r.body || "", media: r.media || [], art: r.art, tone: r.tone }),
      to: b => ({ id: b.id, date: dash(b.date), author: b.author || "", title: b.title || "", body: text(b.body), media: b.media || [], art: b.art || null, tone: b.tone || null }) },
    recipes: { table: "recipes",
      from: r => ({ id: r.id, title: r.title || "", media: r.media || [], art: r.art, tone: r.tone }),
      to: r => ({ id: r.id, title: r.title || "", media: r.media || [], art: r.art || null, tone: r.tone || null }) },
    albums: { table: "albums",
      from: r => ({ id: r.id, title: r.title || "", date: dot(r.date), photos: r.photos || [], art: r.art, tone: r.tone, link: r.link || "" }),
      to: a => ({ id: a.id, title: a.title || "", date: dash(a.date), photos: a.photos || [], art: a.art || null, tone: a.tone || null, link: a.link || null }) },
    classes: { table: "classes",
      from: r => ({ id: r.id, type: r.type, title: r.title, desc: r.description || "", signup: r.signup, membersOnly: r.members_only, mode: r.mode,
        memberOpen: tw(r.member_open), singleOpen: tw(r.single_open), publicOpen: tw(r.public_open), fee: r.fee, memberPays: r.member_pays,
        media: r.media || [], art: r.art, tone: r.tone, sessions: [] }),
      to: c => ({ id: c.id, type: c.type || "class", title: c.title || "", description: c.desc || "", signup: c.signup !== false, members_only: !!c.membersOnly, mode: c.mode || "first",
        member_open: tz(c.memberOpen), single_open: tz(c.singleOpen), public_open: tz(c.publicOpen), fee: +c.fee || 0, member_pays: !!c.memberPays,
        media: c.media || [], art: c.art || null, tone: c.tone || null }) },
    sessions: { table: "sessions",
      from: r => ({ id: r.id, classId: r.class_id, date: r.date, time: r.time || "", place: r.place || "", capacity: r.capacity }),
      to: s => ({ id: s.id, class_id: s.classId, date: s.date, time: s.time || null, place: s.place || null, capacity: +s.capacity || 0 }) },
  };
  const ROUND = {
    from: r => ({ id: r.id, semester: r.semester, openAt: tw(r.open_at), closeAt: tw(r.close_at), publishAt: tw(r.publish_at), published: r.published, publishedAt: r.published_at,
      semesterFee: r.semester_fee, intro: r.intro || "", questions: r.questions || [], nextOpen: r.next_open || "", feeDue: r.fee_due || "", finalized: r.finalized, finalizedAt: r.finalized_at }),
    to: r => ({ id: r.id, semester: r.semester || "", open_at: tz(r.openAt), close_at: tz(r.closeAt, true), publish_at: tz(r.publishAt), published: !!r.published,
      semester_fee: +r.semesterFee || 0, intro: r.intro || "", questions: r.questions || [], next_open: r.nextOpen || "", fee_due: r.feeDue || null }),
  };
  const keyOf = (t, row) => (MAP[t].key ? MAP[t].key(row) : String(row.id));

  /* ---------- 讀資料 ---------- */
  let snap = {};   // 上次同步時每張表每一筆的資料庫欄位（JSON），用來找出改了什麼
  const db = { users: [], classes: [], registrations: [], waitlist: [], lottery: [], applications: [], decisions: [],
    news: [], blog: [], recipes: [], albums: [], settings: { apply: null, about: null } };

  async function q(promise) { const { data, error } = await promise; if (error) throw error; return data; }
  const isStaffNow = () => { const u = session && db.users.find(x => x.id === session.user.id); return !!(u && u.role === "staff"); };

  function remember(t, rows) {   // rows：網頁物件
    if (t === "classes") {
      snap.classes = new Map(rows.map(c => [c.id, JSON.stringify(MAP.classes.to(c))]));
      snap.sessions = new Map(rows.flatMap(c => c.sessions.map(s => [s.id, JSON.stringify(MAP.sessions.to({ ...s, classId: c.id }))])));
      return;
    }
    snap[t] = new Map(rows.map(r => [keyOf(t, r), JSON.stringify(MAP[t].to(r))]));
  }

  async function load(t) {
    if (t === "classes") {
      const [cs, ss] = await Promise.all([q(client.from("classes").select("*")), q(client.from("sessions").select("*"))]);
      const list = cs.map(MAP.classes.from);
      ss.map(MAP.sessions.from).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
        .forEach(s => { const c = list.find(x => x.id === s.classId); if (c) { const { classId, ...rest } = s; c.sessions.push(rest); } });
      db.classes.splice(0, db.classes.length, ...list);
    } else if (t === "settings") {
      const [rounds, sets] = await Promise.all([
        q(client.from("application_rounds").select("*").order("created_at", { ascending: false }).limit(1)),
        q(client.from("settings").select("*")),
      ]);
      const about = sets.find(s => s.key === "about");
      db.settings.apply = rounds[0] ? ROUND.from(rounds[0]) : null;
      db.settings.about = about ? about.value : (typeof ABOUT !== "undefined" ? JSON.parse(JSON.stringify(ABOUT)) : null);
      snap.apply = db.settings.apply ? JSON.stringify(ROUND.to(db.settings.apply)) : null;
      snap.about = about ? JSON.stringify(about.value) : null;
      return;
    } else {
      const rows = (await q(client.from(MAP[t].table).select("*"))).map(MAP[t].from);
      db[t].splice(0, db[t].length, ...rows);
    }
    remember(t, db[t]);
  }
  // 學期社員最終名單（定案後，從申請結果整理；只有幹部看得到）
  function deriveFinal() {
    const r = db.settings.apply;
    if (r && r.finalized) r.finalMembers = db.applications.filter(a => a.roundId === r.id && a.result === "member").map(a => ({ id: a.userId, sid: a.sid, name: a.name, dept: a.dept, email: a.email }));
  }
  async function loadSeats(classIds) {
    await Promise.all(classIds.map(async id => {
      try { (await q(client.rpc("seat_counts", { p_class: id }))).forEach(r => { seatMap[r.session_id] = r.taken; }); } catch (e) { console.warn(e); }
    }));
  }
  async function reload(tables) {
    for (const t of tables) await load(t);
    if (tables.includes("applications") || tables.includes("settings")) deriveFinal();
  }

  /* ---------- 存資料：只送出改過的欄位 ---------- */
  const ORDER = ["users", "classes", "sessions", "news", "blog", "recipes", "albums", "registrations", "waitlist", "lottery", "applications", "decisions"];
  function currentRows(t) {
    if (t === "sessions") return db.classes.flatMap(c => (c.sessions || []).map(s => ({ ...s, classId: c.id })));
    return db[t] || [];
  }
  async function pushTable(t) {
    const m = MAP[t], before = snap[t] || new Map(), now = new Map();
    for (const row of currentRows(t)) {
      if (["registrations", "waitlist", "lottery", "applications"].includes(t) && !isUuid(row.id)) row.id = crypto.randomUUID();
      now.set(keyOf(t, row), [row, m.to(row)]);
    }
    const match = (k, out) => m.match ? m.match(out) : { id: k };
    // 刪除（子表先刪：sessions 在 classes 後面處理，但刪除不受影響，因為有 on delete cascade）
    for (const [k, js] of before) if (!now.has(k)) {
      let del = client.from(m.table).delete();
      for (const [col, v] of Object.entries(match(k, JSON.parse(js)))) del = del.eq(col, v);
      await q(del);
      before.delete(k);
    }
    for (const [k, [, out]] of now) {
      const js = JSON.stringify(out);
      if (!before.has(k)) { await q(client.from(m.table).insert(out)); before.set(k, js); continue; }
      if (before.get(k) === js) continue;
      const old = JSON.parse(before.get(k)), diff = {};
      for (const col of Object.keys(out)) if (JSON.stringify(out[col]) !== JSON.stringify(old[col])) diff[col] = out[col];
      let up = client.from(m.table).update(diff);
      for (const [col, v] of Object.entries(match(k, out))) up = up.eq(col, v);
      await q(up);
      before.set(k, js);
    }
    snap[t] = before;
  }
  async function pushSettings() {
    const r = db.settings.apply;
    if (r) {
      if (!isUuid(r.id)) r.id = crypto.randomUUID();
      const out = ROUND.to(r), js = JSON.stringify(out);
      if (js !== snap.apply) {
        const prev = snap.apply && JSON.parse(snap.apply);
        if (!prev || prev.id !== out.id) await q(client.from("application_rounds").insert(out));
        else { const { id, ...rest } = out; await q(client.from("application_rounds").update(rest).eq("id", id)); }
        snap.apply = js;
      }
    }
    const about = db.settings.about, ajs = about ? JSON.stringify(about) : null;
    if (ajs && ajs !== snap.about) { await q(client.from("settings").upsert({ key: "about", value: about })); snap.about = ajs; }
  }
  // 送回資料庫是非同步的：頁面要重新整理或換頁前，先用 flush() 等送完（不然會被中斷、沒存到）
  let chain = Promise.resolve(), scheduled = false, pending = 0, lastOk = true;
  function save() {
    if (scheduled) return true;
    scheduled = true; pending++;
    queueMicrotask(() => {
      scheduled = false;
      chain = chain.then(async () => {
        try {
          for (const t of ORDER) if (MAP[t]) await pushTable(t);
          await pushSettings();
          lastOk = true;
        } catch (e) {
          lastOk = false;
          console.error(e);
          (typeof toast === "function" ? toast : alert)(`儲存失敗：${errorText(e)}`);
          await reload([...ORDER.filter(t => t !== "sessions"), "settings"]).catch(() => {});
          if (typeof PAGES === "object" && PAGES[document.body.dataset.page]) PAGES[document.body.dataset.page]();
        } finally { pending--; }
      });
    });
    return true;
  }
  async function flush() {
    await new Promise(r => setTimeout(r, 0));   // 讓已排進去的 save 先開始
    await chain;
    return lastOk;
  }
  window.addEventListener("beforeunload", e => { if (pending > 0) { e.preventDefault(); e.returnValue = ""; } });
  const errorText = e => {
    const m = (e && (e.message || e.details)) || String(e);
    if (/profiles_sid_format/.test(m)) return "學號格式不對（1 個大寫英文字母＋9 位數字）";
    if (/duplicate key.*sid|profiles_sid_key/.test(m)) return "這個學號已經有人註冊了";
    if (/row-level security|permission denied/i.test(m)) return "沒有權限";
    return m;
  };
  // 本機已經知道、不用送回資料庫的改變（例如逾期的保留名額，資料庫自己會處理）
  function acceptLocal(t, row) { if (snap[t]) snap[t].set(keyOf(t, row), JSON.stringify(MAP[t].to(row))); }

  /* ---------- 啟動 ---------- */
  function loadSdk() {
    if (window.supabase && window.supabase.createClient) return Promise.resolve();
    return new Promise((ok, fail) => { const s = document.createElement("script"); s.src = SDK; s.onload = ok; s.onerror = () => fail(new Error("無法載入 Supabase")); document.head.appendChild(s); });
  }
  async function init() {
    if (!live) return;
    document.documentElement.classList.add("live");
    await loadSdk();
    client = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "pkce" } });
    ({ data: { session } } = await client.auth.getSession());
    try { const t = await q(client.rpc("server_now")); serverOffset = new Date(t).getTime() - Date.now(); } catch {}
    if (session) {
      await load("users");
      profileMissing = !db.users.some(u => u.id === session.user.id);
      if (isStaffNow()) { try { await q(client.rpc("expire_holds")); } catch {} }
    }
    await Promise.all(["classes", "news", "blog", "recipes", "albums", "settings"].map(load));
    if (session && !profileMissing) await Promise.all(["registrations", "waitlist", "lottery", "applications", "decisions"].map(load));
    deriveFinal();
    await loadSeats(db.classes.filter(c => !c.sessions.length || c.sessions.some(s => s.date >= TODAY)).map(c => c.id));
    Store.attach(db, { save, flush, live: true });
  }

  /* ---------- 登入 ---------- */
  const auth = {
    get user() { return session ? session.user : null; },
    get profileMissing() { return profileMissing; },
    async signIn() {
      const { error } = await client.auth.signInWithOAuth({ provider: "google", options: { redirectTo: new URL("login.html", location.href).href } });
      if (error) throw error;
    },
    async signOut() { await client.auth.signOut(); },
    async createProfile({ name, sid, dept }) {   // 第一次登入：只送姓名、學號、系級、信箱（其他欄位資料庫會強制用預設值）
      const { error } = await client.from("profiles").insert({ id: session.user.id, email: session.user.email, name, sid, dept });
      if (error) return { ok: false, message: errorText(error) };
      return { ok: true };
    },
  };

  /* ---------- 報名、申請：資料庫函式 ---------- */
  async function rpc(name, args, after = []) {
    let res;
    try { res = await q(client.rpc(name, args)); }
    catch (e) { console.error(e); return { ok: false, code: "error", message: errorText(e) }; }
    if (after.length) await reload(after);
    return res;
  }
  const classOfSession = id => (db.classes.find(c => c.sessions.some(s => s.id === id)) || {}).id;
  const api = {
    async serverNow() { return new Date(await q(client.rpc("server_now"))); },
    async seatCounts(classId) {
      const rows = await q(client.rpc("seat_counts", { p_class: classId }));
      rows.forEach(r => { seatMap[r.session_id] = r.taken; });
      return rows;
    },
    async register(sessionId, requestId) {
      const res = await rpc("register_session", { p_session: sessionId, p_request: requestId || null }, ["registrations", "waitlist"]);
      await loadSeats([classOfSession(sessionId)]);
      return res;
    },
    complete: (regId, friends, last5, transferAt) => rpc("complete_registration", { p_reg: regId, p_friends: friends || "", p_last5: last5 || "", p_transfer_at: transferAt || "" }, ["registrations"]),
    joinWaitlist: sessionId => rpc("join_waitlist", { p_session: sessionId }, ["waitlist"]),
    lotteryEnter: (sessionId, requestId) => rpc("lottery_enter", { p_session: sessionId, p_request: requestId || null }, ["lottery"]),
    submitApplication: (roundId, phone, answers) => rpc("submit_application", { p_round: roundId, p_phone: phone || "", p_answers: answers || {} }, isStaffNow() ? ["applications"] : []),
    async myApplication(roundId) { try { return await q(client.rpc("my_application", { p_round: roundId })); } catch (e) { console.error(e); return null; } },
    submitSemesterFee: (last5, transferAt) => rpc("submit_semester_fee", { p_last5: last5, p_transfer_at: transferAt || "" }, ["users"]),
    staffPublish: roundId => rpc("staff_publish_results", { p_round: roundId }, ["users", "settings", "decisions", "applications"]),
    staffSetDecision: (roundId, sid, decision) => rpc("staff_set_decision", { p_round: roundId, p_sid: sid, p_decision: decision }, ["users", "decisions"]),
    staffFinalize: roundId => rpc("staff_finalize_round", { p_round: roundId }, ["users", "settings", "applications", "decisions"]),
    async staffPromote(sessionId) {
      const res = await rpc("staff_promote_waitlist", { p_session: sessionId }, ["registrations", "waitlist"]);
      if (res && res.ok && !res.name) { const u = db.users.find(x => x.id === res.user_id); if (u) res.name = u.name; }
      return res;
    },
    staffRunLottery: classId => rpc("staff_run_lottery", { p_class: classId }, ["registrations", "lottery"]),
  };

  return { live, init, auth, api, reload, acceptLocal, seats: seatMap, get client() { return client; } };
})();

// 正式版：Api 的每個函式改走資料庫（預覽版維持原本的模擬）
if (Backend.live) Object.assign(Api, Backend.api);
