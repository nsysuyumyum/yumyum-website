/* =========================================================
   資料層（預覽版）
   目前把資料存在瀏覽器的 localStorage，只有自己看得到，清除瀏覽資料就會回到範例資料。
   之後換成 Supabase 時，只要改這個檔案裡的函式，畫面和後台都不用動。

   資料表：
     users          使用者  { id, name, sid, dept, email, role: staff|member|single|general, staffTitle, feePaid, feeStatus: unpaid|reviewing|paid, feeLast5, joined }
     classes        社課    （從 data.js 的 CLASSES 複製，場次名額可以在後台修改）
     registrations  報名    { id, classId, sessionId, userId, name, sid, dept, email, kind: staff|member|single|guest(非社員)|reserved(內定),
                              friends(共同參與人), last5, fee, status: held(保留名額)|reviewing(待對帳)|confirmed|cancelled, group, createdAt }
     applications   學期社員申請 { id, roundId, userId, name, sid, dept, email, phone, answers, result(公布後), createdAt }
     decisions      幹部匯入的結果 { id, roundId, sid, decision: member|single }（公布前只有幹部看得到）
     news / blog / recipes / albums  公告、幹部日誌、食譜、活動相簿（幹部在各頁面編輯）
     settings       設定    { apply: {...}, about: {...} }
   ========================================================= */

const Store = (function () {
  const KEY = "ym-db-v6";
  let db = null, hooks = null;   // hooks：正式版（Supabase）接上後由 backend.js 提供 save
  const UUID_TABLES = ["registrations", "waitlist", "lottery", "applications"];

  const uid = p => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const now = () => new Date().toISOString();
  const clone = o => JSON.parse(JSON.stringify(o));

  /* ---------- 範例資料 ---------- */
  function seed() {
    const SUR = "王陳林黃張李吳劉蔡楊許鄭謝郭洪曾邱廖賴周";
    const GIV = ["柔安", "雅婷", "怡君", "家豪", "宜蓁", "冠宇", "欣妤", "柏翰", "佳穎", "承恩", "品妍", "宥廷", "子晴", "彥廷", "詩涵", "俊傑", "思妤", "建宏", "郁婷", "志豪", "芷涵", "宇翔", "心怡", "睿哲"];
    const DEPT = ["資管", "企管", "財管", "化學", "物理", "海資", "中文", "外文", "電機", "機電", "政經", "劇藝"];
    const users = [];
    const add = u => { users.push({ feePaid: false, last5: "", staffTitle: "", joined: "2026.09.01", ...u }); return u; };

    Object.entries(DEMO_USERS).forEach(([k, u]) => u && add({ id: `u-${k}`, name: u.name, sid: u.sid, dept: u.dept, email: u.email, role: u.roles[0], staffTitle: u.staffTitle || "", feePaid: !!u.feePaid, joined: u.joined }));
    for (let i = 0; i < 24; i++) {
      add({ id: `u-m${i}`, name: SUR[i % SUR.length] + GIV[i], sid: `B12${4000100 + i}`, dept: `${DEPT[i % DEPT.length]}11${5 + (i % 3)}`,
        email: `member${i}@example.com`, role: "member", feePaid: i % 7 !== 3, joined: "2026.09.05" });
    }
    for (let i = 0; i < 6; i++) {
      add({ id: `u-g${i}`, name: SUR[(i + 7) % SUR.length] + GIV[(i + 11) % GIV.length], sid: `B11${3000200 + i}`, dept: `${DEPT[(i + 3) % DEPT.length]}114`,
        email: `general${i}@example.com`, role: "general", joined: "2026.10.01" });
    }

    const classes = clone(CLASSES);
    const registrations = [];
    const reg = (u, c, s, extra = {}) => registrations.push({ id: uid("r"), classId: c, sessionId: s, userId: u.id, name: u.name, sid: u.sid, dept: u.dept, email: u.email,
      kind: u.role === "general" ? "guest" : u.role, friends: "", last5: "", status: "confirmed", group: "", createdAt: now(), ...extra });
    const members = users.filter(u => u.role === "member" && u.id !== "u-member");
    reg(users.find(u => u.id === "u-member"), "strawberry-roll", "s1", { friends: members[0].name });
    members.slice(0, 9).forEach((u, i) => reg(u, "strawberry-roll", "s1", i === 0 ? { friends: "王小明" } : i % 4 === 1 ? { friends: members[i + 1].name } : {}));
    members.slice(9, 19).forEach((u, i) => reg(u, "strawberry-roll", "s2", i % 3 === 0 ? { friends: members[9 + ((i + 1) % 10)].sid } : {}));
    reg(users.find(u => u.id === "u-member"), "basque", "b1");

    // 有申請但沒抽中的人 → 單堂社員
    users.filter(u => u.role === "general" && u.id !== "u-general").slice(0, 4).forEach(u => { u.role = "single"; });
    users.forEach(u => { u.feeStatus = u.feePaid ? "paid" : "unpaid"; u.feeLast5 = ""; });
    const applications = [];
    return { users, classes, registrations, applications, decisions: [],
      news: clone(NEWS).map(n => ({ ...n, id: String(n.id) })), blog: clone(BLOG).map(b => ({ ...b, id: String(b.id) })),
      recipes: clone(RECIPES), albums: clone(ALBUMS), settings: { apply: clone(APPLY), about: clone(ABOUT) } };
  }

  function load() {
    if (db) return db;
    if (hooks) return db;
    try { db = JSON.parse(localStorage.getItem(KEY)); } catch { db = null; }
    if (!db || !db.users) { db = seed(); save(); }
    // 預覽用的預設帳號（頁尾切換身分用：陳社長、王小明…）：被刪掉就補回預設資料；身分組固定成切換選單上的身分
    // （例如「非社員」一定是非社員），被改掉的話改回來，其他資料不動
    let restored = 0;
    Object.entries(DEMO_USERS).forEach(([k, u]) => {
      if (!u) return;
      const cur = db.users.find(x => x.id === `u-${k}`);
      if (cur) {
        const title = u.roles[0] === "staff" ? (cur.staffTitle || u.staffTitle || "") : "";
        if (cur.role !== u.roles[0] || cur.staffTitle !== title) { cur.role = u.roles[0]; cur.staffTitle = title; restored++; }
        return;
      }
      db.users.push({ id: `u-${k}`, name: u.name, sid: u.sid, dept: u.dept, email: u.email, role: u.roles[0], staffTitle: u.staffTitle || "",
        feePaid: !!u.feePaid, feeStatus: u.feePaid ? "paid" : "unpaid", feeLast5: "", last5: "", joined: u.joined || "2026.09.01" });
      restored++;
    });
    // 舊預覽只清理範例文案，保留使用者另填的內容與報名紀錄。
    const party = db.classes?.find(c => c.id === "xmas-party");
    if (party && /^社員限定・聖誕交換禮物派對（範例）$/.test(party.title)) {
      party.title = party.title.split("・")[1];
      restored++;
    }
    if (party?.desc === "一起做聖誕餅乾、交換禮物！學期社員優先報名，剩下的名額開放給單堂社員。") {
      party.desc = "一起做聖誕餅乾、交換禮物！";
      restored++;
    }
    const round = db.settings?.apply;
    if (round?.id === "round-115-2" && round.intro?.endsWith("（範例）")) {
      const intro = round.intro.replace(/，還有社員限定活動的報名資格(?=。申請截止後)/, "");
      if (intro !== round.intro) { round.intro = intro; restored++; }
    }
    if (restored) save();
    db.waitlist = db.waitlist || [];   // 候補
    db.lottery = db.lottery || [];     // 抽籤登記
    db.decisions = db.decisions || []; // 申請結果（公布前）
    return db;
  }
  function save() {
    if (hooks) return hooks.save();
    try { localStorage.setItem(KEY, JSON.stringify(db)); return true; } catch { return false; }
  }

  return {
    all(t) { return load()[t]; },
    get(t, id) { return load()[t].find(r => String(r.id) === String(id)); },
    setting(k) { return load().settings[k]; },
    setSetting(k, v) {
      const settings = load().settings;
      if (k === "apply" && settings.apply && settings.apply.id !== v.id)
        settings.rounds = [settings.apply, ...(settings.rounds || []).filter(x => x.id !== settings.apply.id)];
      settings[k] = v; save();
    },
    insert(t, row) { const r = { id: hooks && UUID_TABLES.includes(t) && crypto.randomUUID ? crypto.randomUUID() : uid(t[0]), createdAt: now(), ...row }; load()[t].push(r); save(); return r; },
    update(t, id, patch) { const r = this.get(t, id); if (r) { Object.assign(r, patch); save(); } return r; },
    remove(t, id) {
      const d = load(), row = this.get(t,id);
      if (!hooks && row) (d.settings.recycle ||= []).unshift({id:uid("bin"),source:t,label:row.title || row.name || id,at:now(),row});
      d[t] = d[t].filter(r => String(r.id) !== String(id)); save();
    },
    save,
    // 等資料送回資料庫（正式版）；預覽版存在瀏覽器、馬上完成。回傳是否成功
    flush() { return hooks && hooks.flush ? hooks.flush() : Promise.resolve(true); },
    // 預覽切換身分用的預設帳號（會員名單裡不能改身分組、不能刪）
    isDemoUser(u) { const m = /^u-(\w+)$/.exec(String(u && u.id)); return !!(m && typeof DEMO_USERS !== "undefined" && DEMO_USERS[m[1]]); },
    reset() { if (hooks) return location.reload(); try { localStorage.removeItem(KEY); } catch {} db = null; load(); },
    // 正式版：換成從資料庫讀來的資料，之後的 save() 會送回資料庫
    attach(newDb, h) { db = newDb; db.waitlist = db.waitlist || []; db.lottery = db.lottery || []; db.decisions = db.decisions || []; hooks = h; },
    get live() { return !!hooks; },
  };
})();
