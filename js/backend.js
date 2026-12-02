/* =========================================================
   正式版資料層：接 Supabase
   - 在正式網址（*.github.io）自動切到 Supabase；Claude 上的預覽頁面照舊用瀏覽器裡的範例資料
   - 開頁時把「這一頁需要、這個人有權限看的資料」讀進 Store（權限由資料庫的 RLS 決定），頁面照舊同步讀 Store
     · 每頁只抓需要的資料：列表頁只拿標題和封面，詳細頁才拿完整內容（PAGE_PLAN）
     · 能同時發的請求一起發：大部分頁面兩趟就讀完
     · 先顯示上次看過的內容（存在瀏覽器），背景再換成最新資料（CACHE_PAGES；幹部不用）
   - 頁面改資料後呼叫 Store.save()：這裡比對上次同步的內容，只把改過的欄位送回資料庫
   - 照片和 PDF 頁面存在 Supabase Storage（media 空間），資料庫只記網址；存檔時才上傳
   - 報名、申請等動作走資料庫函式（rpc），做完重新讀相關資料
   ========================================================= */

const Backend = (function () {
  const SUPABASE_URL = "https://atmnhnndhzpeseapbkxc.supabase.co";
  const SUPABASE_KEY = "sb_publishable_83XZ7qPl6ttUPTjMCbgFiw_QrhK8Bpa";   // 公開金鑰（publishable／anon），可以放在網頁上
  const SDK = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2";
  const live = /\.github\.io$/i.test(location.hostname) || /[?&]live=1\b/.test(location.search);
  const BUCKET = "media";   // Supabase Storage 的空間名稱（schema.sql 會建立）
  const AUTH_KEY = `sb-${new URL(SUPABASE_URL).hostname.split(".")[0]}-auth-token`;   // supabase-js 在瀏覽器存登入狀態的位置
  const CACHE_KEY = "ym-cache-v1:";
  const MOVED_KEY = "ym-media-moved-v1";

  let client = null, session = null, profileMissing = false;
  let clientReady = null;   // SDK 載入、確認登入狀態之後才能呼叫資料庫
  const ready = () => clientReady || Promise.resolve();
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
      from: r => ({ id: r.id, title: r.title || "", date: dot(r.date), photos: r.photos || [], art: r.art, tone: r.tone, link: r.link || "",
        ...(r.photo_count != null ? { photoCount: r.photo_count } : {}) }),   // 列表頁只拿封面，張數另外算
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

  /* ---------- 每頁只抓需要的資料 ----------
     內容表（社課、公告、日誌、食譜、相簿）依頁面決定怎麼抓：
       list：列表頁，照片只拿第一張（封面），相簿另外拿張數
       one ：詳細頁，只拿網址 ?id= 的那一筆（沒有 id 或找不到就整張表）
       full：整張表
     沒列出的內容表那一頁就不抓；沒列在這裡的頁面一律整張表。
     會員相關的表（會員資料、報名、候補、抽籤、申請）和設定：登入就每頁都抓（一般人只看得到自己的，資料量小） */
  const PAGE_PLAN = {
    home: { news: "list", albums: "list", classes: "list" },
    news: { news: "list" }, "news-detail": { news: "one" },
    blog: { blog: "list" }, "blog-detail": { blog: "one" },
    gallery: { albums: "list" }, "gallery-detail": { albums: "one" },
    recipe: { recipes: "list" }, "recipe-detail": { recipes: "one" },
    event: { classes: "list" }, "event-detail": { classes: "full" },
    profile: { classes: "list" }, members: { classes: "list" }, membership: { classes: "list" },
    about: {}, faq: {}, grouping: {}, login: {},
  };
  // 先顯示上次看過的內容的頁面：只看不填表、沒有倒數計時的頁面（報名、Profile、登入每次都重新讀）
  const CACHE_PAGES = new Set(["home", "news", "news-detail", "blog", "blog-detail", "gallery", "gallery-detail", "recipe", "recipe-detail", "about", "faq", "event"]);
  const CONTENT = ["classes", "news", "blog", "recipes", "albums"];
  const PRIVATE = ["users", "registrations", "waitlist", "lottery", "applications", "decisions"];
  const HEAVY = { news: "media", blog: "media", recipes: "media", classes: "media", albums: "photos" };   // 存照片的欄位
  const LIST_COLS = {   // 列表頁要的欄位（照片欄位另外只拿第一張）
    news: "id,date,type,title,body", blog: "id,date,author,title,body,art,tone", recipes: "id,title,art,tone",
    albums: "id,title,date,art,tone,link,photo_count",
    classes: "id,type,title,description,signup,members_only,mode,member_open,single_open,public_open,fee,member_pays,art,tone",
  };
  const partial = new WeakSet();   // 列表頁讀到的資料只有封面：存檔時不能把照片欄位送回去（會蓋掉其他照片）
  const loaded = new Set();        // 這一頁讀過的表（重新讀取時只讀這些）
  let plan = {};
  const pageId = () => new URLSearchParams(location.search).get("id") || "";
  const isUpcoming = c => !c.sessions.length || c.sessions.some(s => s.date >= TODAY);

  async function selectRows(t, mode) {
    const table = MAP[t].table, col = HEAVY[t];
    if (mode === "one" && pageId()) {
      try { const rows = await q(client.from(table).select("*").eq("id", pageId())); if (rows.length) return { rows, mode: "one" }; }
      catch (e) { console.warn(e); }
    }
    if (mode === "list") {
      try {
        const rows = await q(client.from(table).select(`${LIST_COLS[t]},cover:${col}->0`));
        return { rows: rows.map(({ cover, ...r }) => ({ ...r, [col]: cover ? [cover] : [] })), mode: "list" };
      } catch (e) { console.warn(`${table}：改成讀整張表`, e); }   // 資料庫還沒更新（例如還沒有 photo_count）就退回整張表
    }
    return { rows: await q(client.from(table).select("*")), mode: "full" };
  }
  async function fetchTable(t, mode = "full") {
    if (t === "classes") {
      const [{ rows: cs, mode: m }, ss] = await Promise.all([selectRows("classes", mode), q(client.from("sessions").select("*"))]);
      const list = cs.map(MAP.classes.from);
      ss.map(MAP.sessions.from).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
        .forEach(s => { const c = list.find(x => x.id === s.classId); if (c) { const { classId, ...rest } = s; c.sessions.push(rest); } });
      return { rows: list, mode: m };
    }
    const { rows, mode: m } = await selectRows(t, mode);
    return { rows: rows.map(MAP[t].from), mode: m };
  }
  async function fetchSettings() {
    const [rounds, sets] = await Promise.all([
      q(client.from("application_rounds").select("*").order("created_at", { ascending: false }).limit(1)),
      q(client.from("settings").select("*")),
    ]);
    const about = sets.find(s => s.key === "about");
    return { apply: rounds[0] ? ROUND.from(rounds[0]) : null, about: about ? about.value : null };
  }
  async function fetchSeats(classIds) {
    const seats = {};
    await Promise.all(classIds.map(async id => {
      try { (await q(client.rpc("seat_counts", { p_class: id }))).forEach(r => { seats[r.session_id] = r.taken; }); } catch (e) { console.warn(e); }
    }));
    return seats;
  }
  async function loadSeats(classIds) { Object.assign(seatMap, await fetchSeats(classIds)); }

  // 讀這一頁要的全部資料。第一趟：所有表和伺服器時間同時發；第二趟：剩餘名額（要先知道有哪些社課）
  // 幹部另外先把逾期的保留名額取消，有取消才重讀報名
  async function fetchAll() {
    const data = { modes: {}, tables: {}, settings: null, seats: {} };
    const put = t => r => { data.tables[t] = r.rows; data.modes[t] = r.mode; };
    await Promise.all([
      q(client.rpc("server_now")).then(t => { serverOffset = new Date(t).getTime() - Date.now(); }).catch(() => {}),
      fetchSettings().then(s => { data.settings = s; }),
      ...CONTENT.filter(t => plan[t]).map(t => fetchTable(t, plan[t]).then(put(t))),
      ...(session ? PRIVATE : []).map(t => fetchTable(t).then(put(t))),
    ]);
    const me = session && data.tables.users.find(u => u.id === session.user.id);
    await Promise.all([
      me && me.role === "staff" && q(client.rpc("expire_holds")).catch(() => 0).then(n => n ? fetchTable("registrations").then(put("registrations")) : null),
      data.tables.classes && fetchSeats(data.tables.classes.filter(isUpcoming).map(c => c.id)).then(s => { data.seats = s; }),
    ]);
    return data;
  }
  function applyTable(t, rows, mode) {
    if (mode === "list") rows.forEach(r => partial.add(r));
    db[t].splice(0, db[t].length, ...rows);
    remember(t, db[t]);
    loaded.add(t);
  }
  function applySettings(s) {
    db.settings.apply = s.apply;
    db.settings.about = s.about != null ? s.about : (typeof ABOUT !== "undefined" ? JSON.parse(JSON.stringify(ABOUT)) : null);
    snap.apply = s.apply ? JSON.stringify(ROUND.to(s.apply)) : null;
    snap.about = s.about != null ? JSON.stringify(s.about) : null;
  }
  function applyAll(data) {
    for (const t of [...loaded]) if (!data.tables[t]) applyTable(t, [], "full"), loaded.delete(t);   // 例如已經登出：清掉上次的會員資料
    for (const [t, rows] of Object.entries(data.tables)) applyTable(t, rows, data.modes[t]);
    applySettings(data.settings);
    Object.keys(seatMap).forEach(k => delete seatMap[k]);
    Object.assign(seatMap, data.seats);
    profileMissing = !!session && !db.users.some(u => u.id === session.user.id);
    deriveFinal();
  }
  // 學期社員最終名單（定案後，從申請結果整理；只有幹部看得到）
  function deriveFinal() {
    const r = db.settings.apply;
    if (r && r.finalized) r.finalMembers = db.applications.filter(a => a.roundId === r.id && a.result === "member").map(a => ({ id: a.userId, sid: a.sid, name: a.name, dept: a.dept, email: a.email }));
  }
  async function load(t) {
    if (t === "settings") return applySettings(await fetchSettings());
    const { rows, mode } = await fetchTable(t, plan[t] || "full");
    applyTable(t, rows, mode);
  }
  async function reload(tables) {
    await ready();
    await Promise.all(tables.filter(t => t === "settings" || loaded.has(t)).map(load));
    if (tables.includes("applications") || tables.includes("settings")) deriveFinal();
  }

  /* ---------- 照片和 PDF：存到 Supabase Storage，資料庫只記網址 ---------- */
  const isDataUrl = s => typeof s === "string" && s.startsWith("data:");
  async function upload(dataUrl, folder) {
    const blob = await (await fetch(dataUrl)).blob();
    const ext = { "image/webp": "webp", "image/jpeg": "jpg", "image/png": "png", "image/gif": "gif" }[blob.type] || "bin";
    const path = `${folder}/${crypto.randomUUID()}.${ext}`;
    // 檔名不重複、內容不會變，瀏覽器可以一直記住（一年）
    const { error } = await client.storage.from(BUCKET).upload(path, blob, { contentType: blob.type, cacheControl: "31536000", upsert: false });
    if (error) throw error;
    return client.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
  }
  // 存檔前：把剛上傳（還是 data: 開頭）的圖片傳到檔案空間，換成網址
  // 上傳失敗（例如還沒建立 media 空間）就先照舊存進資料庫，網站不會壞
  let storageBroken = false;
  async function uploadPending() {
    if (storageBroken) return;
    for (const [t, col] of Object.entries(HEAVY)) for (const row of db[t]) {
      if (partial.has(row)) continue;
      for (const it of row[col] || []) if (it && isDataUrl(it.src)) {
        try { it.src = await upload(it.src, t); }
        catch (e) {
          storageBroken = true; console.warn(e);
          (typeof toast === "function" ? toast : alert)("照片沒辦法上傳到檔案空間，這次先存進資料庫（請確認 Supabase 已執行最新的 schema.sql）");
          return;
        }
      }
    }
  }
  // 舊資料搬家：幹部開網頁時在背景把資料庫裡的圖片逐筆搬到檔案空間（每台瀏覽器搬完一次就不再檢查）
  async function migrateMedia() {
    let moved = 0;
    for (const [t, col] of Object.entries(HEAVY)) {
      const table = MAP[t].table;
      for (const { id } of await q(client.from(table).select("id"))) {
        const [row] = await q(client.from(table).select(col).eq("id", id));
        const items = (row && row[col]) || [];
        if (!items.some(it => it && isDataUrl(it.src))) continue;
        for (const it of items) if (it && isDataUrl(it.src)) it.src = await upload(it.src, t);
        await q(client.from(table).update({ [col]: items }).eq("id", id));
        moved++;
        // 這一頁已經讀到的同一筆也換成網址，之後存檔才不會把舊的圖片送回去
        const local = db[t].find(r => String(r.id) === String(id));
        if (local) { local[col] = partial.has(local) ? items.slice(0, 1) : items; acceptLocal(t, local); }
      }
    }
    return moved;
  }
  function startMigration() {
    try { if (localStorage.getItem(MOVED_KEY)) return; } catch { return; }
    setTimeout(() => migrateMedia()
      .then(n => { try { localStorage.setItem(MOVED_KEY, "1"); } catch {} if (n && typeof toast === "function") toast(`已把 ${n} 筆資料的照片搬到檔案空間`); })
      .catch(e => console.warn("照片搬到檔案空間失敗，下次開網頁再試", e)), 2000);
  }

  /* ---------- 上次看過的內容：存在瀏覽器，下次先顯示 ---------- */
  function authUid() { try { const s = JSON.parse(localStorage.getItem(AUTH_KEY)); return (s && s.user && s.user.id) || ""; } catch { return ""; } }
  const cacheKey = () => `${CACHE_KEY}${document.body.dataset.page}:${pageId()}`;
  function readCache() {
    try {
      const c = JSON.parse(localStorage.getItem(cacheKey()));
      return c && c.uid === authUid() && Date.now() - c.at < 7 * 864e5 ? c : null;   // 換了帳號或超過 7 天就不用
    } catch { return null; }
  }
  function writeCache(json) {
    const key = cacheKey();
    try {
      if (isStaffNow()) return localStorage.removeItem(key);   // 幹部不存（會員名單等個資不留在瀏覽器）
      localStorage.setItem(key, JSON.stringify({ uid: session ? session.user.id : "", user: session ? { id: session.user.id, email: session.user.email } : null, at: Date.now(), data: json }));
    } catch { try { localStorage.removeItem(key); } catch {} }   // 存不下（例如照片還沒搬到檔案空間、資料太大）就不存
  }
  function clearCache() { try { Object.keys(localStorage).filter(k => k.startsWith(CACHE_KEY)).forEach(k => localStorage.removeItem(k)); } catch {} }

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
      if (partial.has(now.get(k)[0])) delete diff[HEAVY[t]];   // 只有封面的資料不送照片欄位
      if (!Object.keys(diff).length) { before.set(k, js); continue; }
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
  let chain = Promise.resolve(), scheduled = false, pending = 0, lastOk = true, touched = false;
  function save() {
    touched = true;   // 已經開始改資料：背景更新不再覆蓋畫面上的資料
    if (scheduled) return true;
    scheduled = true; pending++;
    queueMicrotask(() => {
      scheduled = false;
      chain = chain.then(async () => {
        try {
          await uploadPending();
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
  // 有存上次內容的頁面：init 馬上回來讓頁面先畫出來，refreshed 等最新資料讀完（有變才回傳 true，頁面要重畫）
  let refreshed = null;
  async function init() {
    if (!live) return;
    document.documentElement.classList.add("live");
    const page = document.body.dataset.page;
    plan = PAGE_PLAN[page] || Object.fromEntries(CONTENT.map(t => [t, "full"]));
    clientReady = (async () => {
      await loadSdk();
      client = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "pkce" } });
      ({ data: { session } } = await client.auth.getSession());
    })();
    chain = clientReady.catch(() => {});   // 存檔要等連上資料庫
    const hooks = { save, flush, live: true };
    const cached = CACHE_PAGES.has(page) ? readCache() : null;
    if (cached) {
      session = cached.user ? { user: cached.user } : null;   // 暫時用上次的登入身分，連上之後換成真的
      applyAll(JSON.parse(cached.data));
      Store.attach(db, hooks);
      refreshed = refresh(cached);
      return;
    }
    await clientReady;
    const data = await fetchAll(), json = JSON.stringify(data);
    applyAll(data);
    Store.attach(db, hooks);
    if (CACHE_PAGES.has(page)) writeCache(json);
    if (isStaffNow()) startMigration();
  }
  async function refresh(cached) {
    await clientReady;
    const data = await fetchAll(), json = JSON.stringify(data);
    const same = json === cached.data && (session ? session.user.id : "") === cached.uid;
    if (!same && touched) return false;   // 讀取期間已經開始改資料：不覆蓋，下次開網頁再更新
    if (!same) applyAll(data);
    writeCache(json);
    if (isStaffNow()) startMigration();
    return !same;
  }

  /* ---------- 登入 ---------- */
  const auth = {
    get user() { return session ? session.user : null; },
    get profileMissing() { return profileMissing; },
    async signIn() {
      await ready();
      const { error } = await client.auth.signInWithOAuth({ provider: "google", options: { redirectTo: new URL("login.html", location.href).href } });
      if (error) throw error;
    },
    async signOut() { await ready(); clearCache(); await client.auth.signOut(); },
    async createProfile({ name, sid, dept }) {   // 第一次登入：只送姓名、學號、系級、信箱（其他欄位資料庫會強制用預設值）
      await ready();
      const { error } = await client.from("profiles").insert({ id: session.user.id, email: session.user.email, name, sid, dept });
      if (error) return { ok: false, message: errorText(error) };
      return { ok: true };
    },
  };

  /* ---------- 報名、申請：資料庫函式 ---------- */
  async function rpc(name, args, after = []) {
    let res;
    await ready();
    try { res = await q(client.rpc(name, args)); }
    catch (e) { console.error(e); return { ok: false, code: "error", message: errorText(e) }; }
    if (after.length) await reload(after);
    return res;
  }
  const classOfSession = id => (db.classes.find(c => c.sessions.some(s => s.id === id)) || {}).id;
  const api = {
    async serverNow() { await ready(); return new Date(await q(client.rpc("server_now"))); },
    async seatCounts(classId) {
      await ready();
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
    async myApplication(roundId) { await ready(); try { return await q(client.rpc("my_application", { p_round: roundId })); } catch (e) { console.error(e); return null; } },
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

  return { live, init, auth, api, reload, acceptLocal, seats: seatMap, get client() { return client; }, get refreshed() { return refreshed; }, migrateMedia };
})();

// 正式版：Api 的每個函式改走資料庫（預覽版維持原本的模擬）
if (Backend.live) Object.assign(Api, Backend.api);
