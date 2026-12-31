/* =========================================================
   社員制度、社課報名、Profile
   目前是「預覽版」：登入狀態用畫面頁尾的「預覽身分」切換，報名不會真的存檔或寄信。
   之後接上 Supabase 後，currentUser() 和送出表單的地方會改成呼叫資料庫。
   ========================================================= */

/* 身分組 */
const ROLE = {
  staff: { label: "幹部", cls: "staff" },
  member: { label: "學期社員", cls: "member" },
  single: { label: "單堂社員", cls: "single" },
  general: { label: "非社員", cls: "general" },
};
/* 報名順序：每一級在自己的開放日起可以報名，前面的人也可以繼續報。幹部不報名、不佔名額 */
const TIERS = [
  { role: "member", open: "memberOpen", label: "學期社員", pay: false },
  { role: "single", open: "singleOpen", label: "單堂社員", pay: true },
  { role: "general", open: "publicOpen", label: "非社員", pay: true },
];
const tierIndex = role => TIERS.findIndex(t => t.role === role);
const tiersFor = () => TIERS;
const STAFF_NO_SIGNUP = "幹部不需要報名社課和活動，也不會算進名額。";
const PHASE = {
  soon: { label: "尚未開放", cls: "not-open" },
  member: { label: "報名中", cls: "enrolling" },
  single: { label: "報名中", cls: "enrolling" },
  general: { label: "報名中", cls: "enrolling" },
  waiting: { label: "開放候補", cls: "soon" },
  full: { label: "額滿", cls: "closed" },
  done: { label: "已結束", cls: "closed" },
};
const REG_STATUS = {
  held: { label: "已保留名額・待完成報名", cls: "soon" },
  reviewing: { label: "繳費資料已送出・等待幹部對帳", cls: "soon" },
  confirmed: { label: "報名成功", cls: "open" },
  done: { label: "已上課", cls: "closed" },
};

/* ---------- 登入狀態（預覽版） ---------- */
function currentRoleKey() {
  try { return localStorage.getItem("ym-demo-role") || "guest"; } catch { return "guest"; }
}
function setRoleKey(k) {
  try { localStorage.setItem("ym-demo-role", k); } catch {}
}
function allClasses() { return Store.all("classes"); }
function findClass(id) { return allClasses().find(c => c.id === id); }
/* 保留名額 24 小時內要完成（付費的要匯款並送出末五碼），超過自動取消，需要重新報名 */
const HOLD_HOURS = 24;
function holdExpiry(r) {
  const s = findClass(r.classId)?.sessions.find(x=>x.id===r.sessionId);
  const limit = Date.parse(r.createdAt) + HOLD_HOURS * 3600e3;
  return new Date(s ? Math.min(limit, registrationCutoff(s,r.fee)) : limit);
}
const holdExpired = r => r.status === "held" && holdExpiry(r).getTime() <= Date.now() + serverOffset;
const localIso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}T${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
const holdUntil = r => fmtDate(taipeiTime(holdExpiry(r).getTime()));
// 正式版由資料庫處理（register_session 等函式會先取消逾期的保留）；預覽版在讀取報名資料前先處理
function compareWaiters(a,b) {
  return tierIndex(effectiveRole(a.u))-tierIndex(effectiveRole(b.u)) ||
    Date.parse(a.w.createdAt)-Date.parse(b.w.createdAt) || String(a.w.id).localeCompare(String(b.w.id));
}
function expireHolds() {
  let n = 0;
  const live = typeof Backend !== "undefined" && Backend.live;
  Store.all("registrations").forEach(r => {
    if (!holdExpired(r)) return;
    r.status = "cancelled"; r.cancelReason = "expired"; n++;
    if (live) Backend.acceptLocal("registrations", r);   // 正式版由資料庫自己取消，這裡只更新畫面
  });
  if (!live && n) Store.save();
  if (!live && typeof Api!=="undefined") Api.fillSessions?.();
}
function activeRegs() { expireHolds(); return Store.all("registrations").filter(r => r.status !== "cancelled"); }
/* 學期社員申請輪次的狀態：none 沒有／before 還沒開放／open 申請中／closed 已截止待公布／published 已公布 */
function currentRound() { return Store.setting("apply"); }
function roundState(r = currentRound()) {
  if (!r || !r.openAt) return "none";
  if (r.published) return "published";
  if (NOW() < r.openAt) return "before";
  if (NOW() <= endOfDay(r.closeAt)) return "open";
  return "closed";
}
// 已公布、但社費對帳還沒結束（最終名單未定案）
const isReconciling = (r = currentRound()) => !!(r && r.published && !r.finalized);
// 實際生效的身分組：申請開放到最終名單定案之前，幹部以外一律是非社員
function effectiveRole(u) {
  if (!u) return null;
  return u.role !== "staff" && (["open", "closed"].includes(roundState()) || isReconciling()) ? "general" : u.role;
}

// 目前登入的帳號 id：正式版是 Google 登入的帳號，預覽版是頁尾選的預覽身分
function currentUserId() {
  if (typeof Backend !== "undefined" && Backend.live) return Backend.auth.user ? Backend.auth.user.id : null;
  const k = currentRoleKey();
  return k === "guest" ? null : `u-${k}`;
}
function currentUser() {
  const id = currentUserId();
  const raw = id ? Store.get("users", id) : null;
  if (!raw) return null;
  const u = { ...raw, role: effectiveRole(raw), savedRole: raw.role };
  const registrations = activeRegs().filter(r => r.userId === u.id).map(r => {
    const c = findClass(r.classId);
    const past = c && c.sessions.some(s=>s.id===r.sessionId && !sessionOpen(s));
    return { ...r, status: past && r.status === "confirmed" ? "done" : r.status };
  });
  return { ...u, roles: [u.role], registrations };
}
function hasRole(u, r) { return !!u && u.roles.includes(r); }
function roleBadges(u) {
  if (!u) return "";
  return u.roles.map(r => `<span class="badge role-${ROLE[r].cls}">${r === "staff" && u.staffTitle ? esc(u.staffTitle) : ROLE[r].label}</span>`).join(" ");
}

/* ---------- 日期與時間 ---------- */
// 現在時間（"YYYY-MM-DDTHH:MM"）。正式版會用伺服器時間校正（serverOffset）
let serverOffset = 0;
const taipeiTime = ms => new Date(ms + 8 * 3600e3).toISOString().slice(0, 19);
function NOW() { return taipeiTime(Date.now() + serverOffset); }
// 依台灣時間計算，跨日及伺服器校時後立即生效。
const today = () => NOW().slice(0, 10);
const endOfDay = iso => iso && iso.length === 10 ? `${iso}T23:59:59` : iso;
const toDate = iso => new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
function fmtDate(iso, withWeek = true) {
  if (!iso) return "";
  const d = toDate(iso);
  const time = iso.length > 10 ? ` ${iso.slice(11, 16)}` : "";
  return `${d.getMonth() + 1}/${d.getDate()}${withWeek ? `（${WEEK[d.getDay()]}）` : ""}${time}`;
}
// 還沒有場次的課（例如場次都被刪掉）當成日期未定、排在最後，不會讓整頁壞掉
const NO_DATE = "9999-12-31";
function lastDate(c) { return (c.sessions || []).map(s => s.date).filter(Boolean).sort().pop() || NO_DATE; }
function firstDate(c) { return (c.sessions || []).map(s => s.date).filter(Boolean).sort()[0] || NO_DATE; }

/* ---------- 社課階段 ---------- */
// 每一級的開放時間（可以只填日期＝當天 00:00，或日期加時間；沒填就沿用前一級）
function openDate(c, i) {
  for (let k = i; k >= 0; k--) if (c[TIERS[k].open]) return c[TIERS[k].open];
  return c.memberOpen || c.publicOpen;
}
function phaseOf(c) {
  if (c.sessions?.length && !openSessions(c).length) return "done";
  // 以各場次結束時間判斷是否還能報名。
  let ph = "soon";
  tiersFor(c).forEach((t, i) => { if (openDate(c, i) <= NOW()) ph = t.role; });
  return ph;
}
const phaseIndex = c => tierIndex(phaseOf(c)); // soon/done → -1
const openSessions = c => c.sessions.filter(sessionOpen);
// 舊資料未填時間時沿用台灣當日結束。僅有一個時間時以該時刻截止。
function sessionEnd(s) {
  const match = (s.time || "").trim().match(/(?:^|[-–—~～至]\s*)((?:[01]?\d|2[0-3]):[0-5]\d)$/);
  return s.date + "T" + (match ? match[1].padStart(5,"0") : "24:00");
}
function sessionOpen(s) {
  return s.date === today() ? NOW() < sessionEnd(s) : s.date > today();
}
// 付費名額須在場次開始前完成送件，未填時間的舊場次沿用當日結束。
function registrationCutoff(s, fee) {
  const start = (s.time || "").trim().match(/^((?:[01]?\d|2[0-3]):[0-5]\d)(?=$|\s*[-–—~～至])/);
  if (fee > 0 && start) return Date.parse(s.date+"T"+start[1].padStart(5,"0")+":00+08:00");
  return Date.parse(sessionEnd(s)+":00+08:00");
}
const paymentClosed = (s,fee) => fee > 0 && !!s && registrationCutoff(s,fee) <= Date.now()+serverOffset;
const signupSessions = (c,role) => openSessions(c).filter(s=>!paymentClosed(s,feeFor(c,role)));
function hasQueue(s) {
  if (typeof Backend !== "undefined" && Backend.live) return !!Backend.seats[s.id]?.has_waitlist;
  return Store.all("waitlist").some(w => w.sessionId === s.id && w.status === "waiting");
}
const onlyWait = (c, s) => (hasQueue(s) || remaining(s) <= 0);
function feeFor(c, role) {
  const pays = role === "member" ? c.memberPays : role === "single" ? c.singlePays !== false : role === "general" && c.generalPays !== false;
  return pays ? Math.max(0, Number(c.fee) || 0) : 0;
}
const hasPayingTier = c => tiersFor(c).some(t => feeFor(c,t.role)>0);
function feeLine(c) {
  const tiers = tiersFor(c);
  const paid = tiers.filter(t=>feeFor(c,t.role)).map(t=>t.label);
  const free = tiers.filter(t=>!feeFor(c,t.role)).map(t=>t.label);
  if (!paid.length) return "費用：免費";
  return `費用：${paid.join("、")} NT$${Number(c.fee)}${free.length ? "・"+free.join("、")+"免費" : ""}。付費者須於保留名額後匯款，幹部對帳後才完成報名。`;
}
function taken(s) {
  // 正式版：列表直接使用名額統計，僅幹部管理單一活動時依本地名單即時計算
  if (typeof Backend !== "undefined" && Backend.live && (document.body.dataset.page !== "event-detail" || !Backend.canManage("operations")) && Backend.seats[s.id] != null) return Backend.seats[s.id].taken;
  return activeRegs().filter(r => r.sessionId === s.id).length;
}
function remaining(s) { return Math.max(0, (s.capacity || 0) - taken(s)); }
function upcomingClasses() { return allClasses().filter(c => phaseOf(c) !== "done").sort((a, b) => firstDate(a).localeCompare(firstDate(b))); }
function pastClasses() { return allClasses().filter(c => phaseOf(c) === "done").sort((a, b) => firstDate(b).localeCompare(firstDate(a))); }

function signupBadge(c, phase) {
  const viewer = currentUserId();
  if (viewer && Store.all("registrations").some(r =>
    r.classId === c.id && r.userId === viewer && r.status === "confirmed"
  )) return { cls: "open", label: "已報名" };
  if (tierIndex(phase) < 0) return PHASE[phase];
  // 訪客依非社員時程顯示，幹部查看活動目前的開放階段。
  const role = (viewer && effectiveRole(Store.get("users", viewer))) || "general";
  if (!openSessions(c).length || tierIndex(role) > tierIndex(phase)) return PHASE.soon;
  const available = signupSessions(c,role);
  if (!available.length) return { cls:"closed", label:"付費報名已截止" };
  if (available.every(s=>onlyWait(c,s))) return PHASE[available.some(hasQueue) ? "waiting" : "full"];
  if (!bankReady() && feeFor(c, role)) return { cls: "closed", label: "付費報名暫停" };
  return PHASE[phase];
}
const resumeLink = id => "event-detail.html?id=" + encodeURIComponent(id) + "#action-box";
function emptyEvents() {
  return `<div class="empty">${siteCopy("home","noEvents")}</div>`;
}
function classCard(c) {
  const phase = phaseOf(c), badge = signupBadge(c, phase);
  return `<a class="event-card" href="event-detail.html?id=${encodeURIComponent(c.id)}">
    <div class="event-info">
      <div class="event-heading">
        <h3>${esc(c.title)}</h3>
        <span class="event-status ${badge.cls}">${badge.label}</span>
      </div>
      ${sessionTable(c, false, true)}
    </div>
  </a>`;
}

/* ---------- 社課詳細頁 ---------- */
const sessionParts = s => [fmtDate(s.date), esc(s.time || ""), esc(s.place || "")].filter(Boolean);
const sessionSummary = s => sessionParts(s).join(" · ");

const sessionIcons = {
  date: `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v5m10-5v5M3 11h18"/></svg>`,
  time: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 6.5V12l3.5 2"/></svg>`,
  place: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22S4 14 4 10a8 8 0 1 1 16 0c0 4-8 12-8 12Z"/><circle cx="12" cy="10" r="3"/></svg>`,
};

function profileSchedule(s) {
  return [["date", fmtDate(s.date)], ["time", s.time], ["place", s.place]]
    .filter(([, value]) => value)
    .map(([key, value]) => `<span>${sessionIcons[key]}<span>${esc(value)}</span></span>`).join("");
}

function sessionTable(c, showRemain, compact = false, fee = 0) {
  if (!c.sessions.length) return '<div class="form-hint">場次未定</div>';
  return `<div class="schedule-list">${c.sessions.map(s => `
    <div class="schedule-line">
      <span>${sessionIcons.date}${fmtDate(s.date)}　${esc(s.time || "時間待定")}</span>
      <span>${sessionIcons.place}${esc(s.place || "地點待定")}</span>
      ${!compact && !sessionOpen(s) ? '<div class="session-seats">已結束</div>' : !compact && fee && paymentClosed(s,fee) ? '<div class="session-seats">付費報名已截止</div>' : !compact && hasQueue(s) ? '<div class="session-seats">僅開放候補</div>' : !compact && s.capacity ? `<div class="session-seats">${showRemain ? `剩 <b data-left="${esc(s.id)}">${remaining(s)}</b> 位` : `名額 ${s.capacity} 位`}</div>` : ""}
    </div>`).join("")}</div>`;
}

function signupSteps(step) {
  return `<ol class="signup-steps" aria-label="報名進度">${["選擇場次", "填寫資料", "報名結果"].map((label, i) =>
    `<li${i === step ? ' aria-current="step"' : ""}>${i + 1} ${label}</li>`).join("")}</ol>`;
}
function regForm(c, user, role) {
  const fee = feeFor(c, role);
  const opts = signupSessions(c,role).filter(s => !onlyWait(c, s)).map(s => {
    const left = remaining(s);
    return `<label class="session-pick" data-pick="${esc(s.id)}"><input type="radio" name="session" value="${esc(s.id)}" required>
      <span><b>${sessionSummary(s)}</b></span><em><span data-left="${esc(s.id)}">剩 ${left} 位</span></em></label>`;
  }).join("");
  return `${signupSteps(0)}<form id="reg-form" class="reg-form">
    <div class="form-row"><label>選擇場次（每個活動限報一場）<span class="req">*</span></label><div class="session-picks">${opts}</div></div>
    <p class="form-hint" style="margin-bottom:12px">${siteCopy("signup","reserve")}，${fee ? `請在保留名額後 ${HOLD_HOURS} 小時內匯款（NT$${fee}）並送出資料，最晚須在場次開始前完成，以較早的時間為準` : `請在 ${HOLD_HOURS} 小時內且場次結束前完成報名`}，逾期自動取消。</p>
    <button class="btn" type="submit" id="reg-submit" style="width:100%;justify-content:center">立即報名</button>
    <div class="reg-msg" id="reg-msg" role="status" aria-live="polite"></div>
  </form>`;
}

function countdownHTML(target) {
  return `<div class="countdown" data-target="${target}"><span>距離開放還有</span><b class="cd-time">--:--:--</b></div>`;
}

/* 匯款時間欄位（報名、學期社費共用）：日期不自動帶入（點日期框時月曆停在今天）、不能選未來；時、分各打 2 位數字（24 小時制） */
const holdMinute = reg => taipeiTime(Date.parse(reg.createdAt)).slice(0, 16).replace("T", " ");
function transferTimeField(id, min = "") {
  return `<div class="form-row"><label for="${id}-date">匯款時間<span class="req">*</span></label>
    <div class="transfer-time">
      <input id="${id}-date" name="transferDate" type="date" ${min ? `min="${min.slice(0,10)}"` : ""} max="${today()}" required aria-label="匯款日期">
      <span class="hm-group"><input name="transferHour" class="transfer-hm" inputmode="numeric" maxlength="2" autocomplete="off" required pattern="([01][0-9]|2[0-3])" placeholder="時" title="00–23，2 位數字" aria-label="匯款時（24 小時制，00–23）"><span>:</span>
      <input name="transferMinute" class="transfer-hm" inputmode="numeric" maxlength="2" autocomplete="off" required pattern="[0-5][0-9]" placeholder="分" title="00–59，2 位數字" aria-label="匯款分（00–59）"></span>
    </div>
    <span class="form-hint">請填實際匯款時間（台灣時間，24 小時制）${min ? `，限 ${min} 起至現在。` : "。"}</span></div>`;
}
// 讀出 "YYYY-MM-DD HH:MM"；沒填完或格式不對回傳空字串
document.addEventListener("focusin", e => {
  if (e.target.name === "transferDate") e.target.max = today();
});
function readTransferTime(form) {
  const d = form.transferDate && form.transferDate.value, h = form.transferHour && form.transferHour.value, m = form.transferMinute && form.transferMinute.value;
  return d && /^([01]\d|2[0-3])$/.test(h || "") && /^[0-5]\d$/.test(m || "") ? `${d} ${h}:${m}` : "";
}

/* 末五碼：只能 5 位阿拉伯數字；匯款時、分：只能 2 位數字（全形數字自動轉半形、其他字元直接濾掉），時打滿 2 位自動跳到分 */
const DIGIT_FIELDS = { last5: 5, transferHour: 2, transferMinute: 2 };
/* 學號：1 個大寫英文字母＋9 位數字（例：B124020000）；打字時自動轉大寫、全形轉半形、去掉空白和其他符號 */
const SID_RE = /^[A-Z][0-9]{9}$/;
const SID_MSG = "學號格式：1 個大寫英文字母＋9 位數字，例如 B124020000";
const normSid = v => String(v || "").replace(/[Ａ-Ｚａ-ｚ０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10);
const INVALID_MSG = {
  last5: "請輸入匯款帳號末五碼：5 位阿拉伯數字（例如 12345）",
  transferHour: "請打 2 位數字的「時」：00–23（24 小時制，例如晚上 9 點打 21、早上 8 點打 08）",
  transferMinute: "請打 2 位數字的「分」：00–59（例如 5 分打 05）",
  transferDate: "請選匯款日期（不能晚於今天）",
};
document.addEventListener("input", e => {
  const el = e.target, max = DIGIT_FIELDS[el.name];
  if (el.name === "transferDate") el.setCustomValidity("");
  if (el.id === "o-sid" || el.dataset.k === "sid") { const v = normSid(el.value); if (v !== el.value) el.value = v; el.setCustomValidity(""); return; }
  if (!max) return;
  const v = el.value.replace(/[０-９]/g, d => String.fromCharCode(d.charCodeAt(0) - 0xFEE0)).replace(/\D/g, "").slice(0, max);
  if (v !== el.value) el.value = v;
  el.setCustomValidity("");
  if (el.name === "transferHour" && v.length === 2 && el.form && el.form.transferMinute) el.form.transferMinute.focus();
});
document.addEventListener("invalid", e => {
  const el = e.target; if (el.validity.customError) return;   // 已經有自訂的錯誤（例如學號重複）就不覆蓋
  if (el.name === "transferDate" && el.validity.rangeUnderflow) {
    el.setCustomValidity("匯款日期不能早於保留名額的日期"); return;
  }
  const msg = el.id === "o-sid" ? SID_MSG : INVALID_MSG[el.name]; if (msg) el.setCustomValidity(msg);
}, true);

const fmtTransfer = t => t ? `${fmtDate(t.slice(0, 10))} ${t.slice(11, 16)}` : "";

function regResultHTML(c, reg, user) {
  const s = c.sessions.find(x => x.id === reg.sessionId) || {};
  const st = REG_STATUS[reg.status];
  if (!st) return "<p>報名狀態待確認，請重新整理。</p>";
  const when = `<b>${sessionSummary(s)}</b>`;
  const fee = reg.fee ?? feeFor(c, user.role);
  const head = `${signupSteps(reg.status === "held" ? 1 : 2)}<p><span class="event-status ${st.cls}">${st.label}</span></p>`;
  if (reg.status === "held") {
    const cancel = `<button class="btn outline" type="button" id="cancel-hold" data-reg="${esc(reg.id)}" data-paid="${fee > 0}" style="width:100%;justify-content:center;margin-top:12px">取消保留名額，回到上一步</button>
      <div class="reg-msg" id="cancel-msg" role="status"></div>`;
    if (fee && !bankReady()) return `${head}<p>${when} 保留至 ${holdUntil(reg)}</p>${bankNotice()}${cancel}`;
    return `${head}<p style="margin-top:10px">已為你保留 ${when} 的名額！${fee ? siteCopy("signup","pay") : "再填一下共同參與人送出，就完成報名。"}</p>
      ${fee ? bankInfo(fee, holdUntil(reg)) : ""}
      <p id="expiry-warning" role="status" class="form-hint" hidden></p>
      <form id="done-form" class="reg-form" style="margin-top:14px" data-reg="${esc(reg.id)}">
        ${fee ? `<div class="form-row"><label for="last5">匯款帳號末五碼<span class="req">*</span></label>
          <input id="last5" name="last5" inputmode="numeric" pattern="[0-9]{5}" maxlength="5" required placeholder="5 位數字，例如 12345" title="5 位阿拉伯數字" autocomplete="off">
          <span class="form-hint">只能填 5 位阿拉伯數字；請在匯款完成後再送出，幹部會用末五碼對帳</span></div>
        ${transferTimeField("reg-transfer", holdMinute(reg))}` : ""}
        <div class="form-row"><label for="friends">共同參與人</label>
          <input id="friends" name="friends" value="${esc(reg.friends || "")}" placeholder="想同組的人：姓名或學號，多人用頓號隔開；沒有可以空白">
          <span class="form-hint">${siteCopy("signup","friends")}</span></div>
        ${fee ? "" : `<p class="form-hint" style="margin-bottom:12px">請於 <b>${holdUntil(reg)}</b> 前送出（最長 ${HOLD_HOURS} 小時，以場次結束為限），逾期會自動取消，需要重新報名。</p>`}
        <button class="btn" type="submit" id="done-submit" style="width:100%;justify-content:center">${fee ? "送出繳費資料，等待對帳 →" : "完成報名 →"}</button>
        <div class="reg-msg" id="done-msg" role="status" aria-live="polite"></div>
      </form>${cancel}`;
  }
  if (reg.status === "reviewing") {
    return `${head}<p style="margin-top:10px"><b>尚未完成報名。</b>已保留 ${when} 的名額，${siteCopy("signup","review")}</p>
      <div class="recipe-note" style="margin-top:12px">匯款帳號末五碼：<b>${esc(reg.last5)}</b>${reg.transferAt ? `　匯款時間：<b>${fmtTransfer(reg.transferAt)}</b>` : ""}　金額：NT$${fee}${reg.friends ? `<br>共同參與人：${esc(reg.friends)}` : ""}</div>
      <p class="form-hint" style="margin-top:10px">${siteCopy("signup","change")}<a style="text-decoration:underline" href="${esc(SITE.email ? "mailto:" + SITE.email : SITE.instagram)}" target="_blank" rel="noopener">聯絡幹部</a>。</p>
      <a class="btn next-step" href="profile.html#my-classes">查看我的報名 →</a>`;
  }
  return `${head}<p style="margin-top:10px">你報名的場次：${when}${reg.group ? `，分在第 <b>${esc(reg.group)}</b> 組` : ""}</p>
    ${reg.friends ? `<p class="form-hint" style="margin-top:6px">共同參與人：${esc(reg.friends)}</p>` : ""}
    <p class="form-hint" style="margin-top:10px">${siteCopy("signup","success")}</p>`;
}

// 之前保留的名額逾期被取消：在報名區上方提醒
function actionBox(c, user) {
  const html = actionBoxInner(c, user);
  const latest = user && Store.all("registrations").filter(r => r.classId === c.id && r.userId === user.id)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0];
  const expired = latest?.cancelReason === "expired" && !user.registrations.some(r => r.classId === c.id);
  return expired && phaseOf(c) !== "done"
    ? `<p class="reg-msg" style="margin:0 0 12px"><b>先前保留的名額已逾期並自動取消。如已匯款，請聯絡幹部。</b></p>${html}` : html;
}
function actionBoxInner(c, user) {
  const ph = phaseOf(c);
  const reg = user && user.registrations.find(r => r.classId === c.id);
  if (reg?.status === "reviewing") return regResultHTML(c, reg, user);
  if (ph === "done") return `<p>${c.type === "class" ? "這堂社課" : "這個活動"}${siteCopy("signup","done")}</p>`;
  if (user && user.role === "staff") return `<p>${STAFF_NO_SIGNUP}</p><p class="form-hint" style="margin-top:8px">參與名單、對帳和分組請用下方的幹部工具。</p>`;
  if (!c.sessions.length) return `<p>${siteCopy("signup","later")}</p>`;
  if (reg) return regResultHTML(c, reg, user);
  if (!user) return `<p>${siteCopy("signup","guest")}</p><p style="margin-top:14px"><a class="btn" href="${loginLink()}">立即報名</a></p>`;
  const waiting = Store.all("waitlist").find(w => w.classId === c.id && w.userId === user.id && w.status === "waiting");
  if (waiting) {
    const s = c.sessions.find(x => x.id === waiting.sessionId) || {};
    if (paymentClosed(s,feeFor(c,user.role))) return "<p>候補場次的匯款期限已過，無法再遞補。</p>";
    return `<p><span class="event-status soon">候補中</span></p><p style="margin-top:10px">你在 <b>${sessionSummary(s)}</b> 場次的候補名單中。${siteCopy("signup","inQueue")}</p>`;
  }
  const role = user.role, my = tierIndex(role), now = phaseIndex(c);
  if (my > now) {
    const at = openDate(c, my);
    return `<p>你是 <b>${ROLE[role].label}</b>，報名時間是 <b>${fmtDate(at?.length === 10 ? at + "T00:00" : at)}</b> 起。</p>
      ${countdownHTML(at)}
      <p class="form-hint" style="margin-top:8px">開放順序：${tiersFor(c).map(t => t.label).join(" → ")}，名額是前面報名後剩下的位子，先報先贏。時間到按鈕會自動出現，不用重新整理。</p>`;
  }
  const available = signupSessions(c,role);
  if (!available.length) return `<p>${REG_MSG.payment_closed}</p>`;
  if (feeFor(c, role) && !bankReady()) return bankNotice();
  const blocked = available.filter(s => onlyWait(c, s));
  if (blocked.length && blocked.length === available.length) return waitlistBox(c, null, blocked);
  const intro = role === "member" && c.type === "class" ? siteCopy("member","member") : "";
  return `${intro ? `<p style="margin-bottom:14px">${intro}</p>` : ""}${regForm(c, user, role)}${blocked.length ? waitlistBox(c, null, blocked) : ""}`;
}

function waitlistBox(c, sessionId, sessions = openSessions(c).filter(s => s.id === sessionId || onlyWait(c, s))) {
  return `<p><b>以下場次僅開放候補</b>。${siteCopy("signup","queue")}</p>
    <form id="wait-form" class="reg-form" style="margin-top:12px">
      <div class="form-row"><label for="wait-session">候補場次</label><select id="wait-session" name="session">${sessions.map(s => `<option value="${esc(s.id)}" ${s.id === sessionId ? "selected" : ""}>${sessionSummary(s)}</option>`).join("")}</select></div>
      <button class="btn outline" type="submit" style="width:100%;justify-content:center">加入候補 →</button>
      <div class="reg-msg" id="wait-msg" role="status" aria-live="polite"></div>
    </form>`;
}

const REG_MSG = {
  login_required: "請先登入",
  profile_incomplete: "請先到 Profile 補上學號",
  not_open: "還沒到你的報名時間",
  expired: `已超過保留期限，名額已取消。已匯款請聯絡幹部`,
  payment_closed: "付費報名已截止，匯款資料須在場次開始前送出。",
  session_over: "這個場次已經結束了",
  already_registered: "你已經報名過這堂了",
  already_waiting: "你已經在候補名單裡了",
  not_found: "找不到這個場次，請重新整理",
  last5_required: "請填寫匯款帳號末五碼（5 位數字）",
  before_hold: "匯款時間不能早於保留名額的時間",
  transfer_at_required: "請填寫匯款時間（日期、時、分），不能晚於現在",
  not_member: "你不是學期社員",
  cancelled: "這筆報名已被取消，請聯絡幹部",
  staff_no_signup: "幹部不需要報名",
};

// 送出：鎖住按鈕、同一次送出用同一個請求編號；網路失敗自動重試（不會重複報名）
async function callWithRetry(fn, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try { return await fn(); }
    catch (e) { if (i === tries - 1) throw e; await new Promise(r => setTimeout(r, 600 * (i + 1) + Math.random() * 400)); }
  }
}
const newRequestId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);

function bankReady() {
  const { bank, account } = BANK;
  return /^[0-9]{3}$/.test(bank) && /^[0-9]{6,20}$/.test(account);
}
function bankNotice(staff = false) {
  return `<div class="notice-box" role="status">${staff
    ? "收款資料未完成，請由授權幹部至「網站內容管理」設定銀行代碼與帳號，再開放收費。"
    : `目前暫停收費，請先不要匯款。如已保留名額，請立即<a style="text-decoration:underline" href="${esc(SITE.email ? "mailto:" + SITE.email : SITE.instagram)}" target="_blank" rel="noopener">聯絡幹部</a>確認期限。`}</div>`;
}
function bankInfo(fee, until) {
  return `<div class="recipe-note transfer-info">
    <strong class="transfer-title">匯款資訊</strong>
    <div class="transfer-fields">
      <strong>銀行代碼</strong><span>${esc(BANK.bank)}</span>
      <strong>帳號</strong><div class="transfer-account">
        <span>${esc(BANK.account)}</span>
        <button class="btn-sm" type="button" data-copy-bank>複製帳號</button>
        <span role="status"></span>
      </div>
      <strong>轉帳金額</strong><span>NT$${Number(fee).toLocaleString("zh-TW")}</span>
    </div>
    <div><strong>匯款時請備註姓名</strong>（範例：王小明）</div>
    ${until ? `<div>請於 <strong>${esc(until)}</strong> 前匯款並送出匯款資訊，逾期自動取消</div>` : ""}
  </div>`;
}
document.addEventListener("click", async e => {
  const btn = e.target.closest("[data-copy-bank]");
  if (!btn || !bankReady()) return;
  const status = btn.nextElementSibling;
  try { await navigator.clipboard.writeText(BANK.account); status.textContent = "已複製"; }
  catch { status.textContent = "請長按帳號手動複製"; }
});
/* ---------- 權益對照 ---------- */
function benefitsHTML(only) {
  const list = only ? BENEFITS.filter(b => b.role === only) : BENEFITS;
  return `<div class="benefits ${only ? "one" : ""}">${list.map(b => `
    <div class="benefit-card role-${b.role}">
      <h4>${esc(b.name)}</h4>
      <p class="benefit-fee">${esc(b.fee)}</p>
      <ul>${b.items.map(([ok, t]) => `<li class="${ok ? "yes" : "no"}"><span aria-label="${ok ? "可" : "不可"}">${ok ? "✓" : "×"}</span>${esc(t)}</li>`).join("")}</ul>
    </div>`).join("")}</div>`;
}

/* ---------- 預覽身分切換 ---------- */
function renderDemoBar() {
  if (typeof Backend !== "undefined" && Backend.live) return;   // 正式版沒有預覽身分切換
  const bar = document.createElement("div");
  bar.className = "demo-bar";
  const k = currentRoleKey();
  bar.innerHTML = `<label for="demo-role">👀 預覽身分</label>
    <select id="demo-role">${[["staff", "幹部"], ["member", "學期社員"], ["single", "單堂社員"], ["general", "非社員"], ["guest", "未登入"]]
      .map(([v, l]) => `<option value="${v}" ${v === k ? "selected" : ""}>${l}</option>`).join("")}</select>`;
  document.body.appendChild(bar);
  bar.querySelector("select").addEventListener("change", e => { clearCompanions(); setRoleKey(e.target.value); location.reload(); });
}

function clearCompanions() {
  try {
    for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith("ym-companions:")) sessionStorage.removeItem(key);
    }
  } catch {}
}

/* ---------- 頁面 ---------- */
Object.assign(PAGES, {
  event() {
    const upcoming = upcomingClasses();
    const general = getParam("audience") === "general" && !isStaff("operations");
    const visible = general ? upcoming.filter(c => phaseOf(c) === "general" &&
      signupSessions(c,"general").length && (!feeFor(c, "general") || bankReady())) : upcoming;
    const filter = general ? `<div class="empty-links">已篩選開放非社員的活動
      <a class="view-more" href="event.html">查看全部活動 →</a></div>` : "";
    $("#event-upcoming").innerHTML = filter + (visible.map(classCard).join("") ||
      (general && upcoming.length ? '<p class="empty">目前沒有開放非社員報名的活動</p>' : emptyEvents()));
    $("#event-past").innerHTML = pastClasses().map(classCard).join("");
  },

  profile() {
    const user = currentUser();
    const el = $("#profile");
    if (!user) {
      el.innerHTML = `<div class="notice-box"><h3>請先登入</h3><p>登入後就能看到你的身分組和社課報名紀錄。</p><p style="margin-top:14px"><a class="btn" href="${loginLink()}">用 Google 登入 →</a></p></div>`;
      return;
    }
    const isMember = hasRole(user, "member");
    const isStaff = hasRole(user, "staff");
    const regs = user.registrations.sort((a,b) => Number(b.status === "held") - Number(a.status === "held")).map(r => {
      const c = findClass(r.classId);
      const s = c && c.sessions.find(x => x.id === r.sessionId);
      if (!c || !s) return "";
      const st = REG_STATUS[r.status];
      return `<a class="session-row" href="event-detail.html?id=${encodeURIComponent(c.id)}">
        <div class="session-date">${profileSchedule(s)}</div>
        <div class="session-meta"><b>${esc(c.title)}</b>${r.group ? `　第 ${r.group} 組` : ""}</div>
        <span class="event-status ${st.cls}">${st.label}</span></a>
        ${r.status === "held" ? `<div class="resume-row"><strong>${holdUntil(r)} 前${(r.fee ?? feeFor(c,user.role)) > 0 ? "送出匯款資料" : "完成報名"}</strong>
          <a class="btn" href="${resumeLink(c.id)}">繼續填寫 →</a></div>` : ""}`;
    }).join("");
    el.innerHTML = `
      <div class="member-card">
        <div class="member-card-top"><span class="logo-text"><strong>${esc(SITE.name)}</strong><small>${esc(SITE.enName)}</small></span><span>${art("whisk").replace("<svg", '<svg width="34" height="34"')}</span></div>
        <div class="member-name">${esc(user.name)}</div>
        <div class="member-roles">${roleBadges(user)}</div>
        <div class="member-meta"><span>${esc(user.dept)}</span><span>學號 ${esc(user.sid)}</span><span>加入 ${esc(user.joined)}</span></div>
        ${isMember ? `<p class="member-meta">學期社費：${{paid:"已繳清",reviewing:"已匯款・待對帳"}[user.feeStatus] || "待繳費"}
          ${user.feeStatus==="paid" ? "" : '<a class="view-more" href="membership.html">查看繳費資訊 →</a>'}</p>` : ""}
      </div>
      <div class="profile-grid single">
        ${isStaff ? `<div class="article" style="max-width:none">
          <h3 class="sub-h" style="margin-top:0">幹部功能</h3>
          ${!Store.live || Backend.canManage("content") ? '<p><a class="btn" href="content.html">網站內容管理 →</a></p>' : ""}
          ${!Store.live || Backend.canManage("operations") ? '<p style="margin-top:12px"><a class="btn outline" href="membership.html">社員申請管理 →</a></p>' : ""}
          ${!Store.live || Backend.canManage("operations") ? '<p style="margin-top:12px"><a class="btn outline" href="members.html">會員名單 →</a></p>' : ""}
        </div>` : ""}
        ${isStaff ? "" : `<div class="article" style="max-width:none">
          <h3 class="sub-h" id="my-classes" style="margin-top:0">我的活動</h3>
          ${regs ? `<div class="session-list">${regs}</div>` : `<p class="empty" style="padding:20px">${siteCopy("member","noRecords")}<a href="event.html" style="color:var(--caramel-dark)">${siteCopy("member","goEvents")}</a></p>`}
        </div>`}
      </div>
      <p class="form-hint" style="text-align:center;margin-top:20px"><button class="view-more" id="logout" type="button">登出</button></p>`;
    if (location.hash === "#my-classes") $("#my-classes")?.scrollIntoView({ block: "center" });
    $("#logout").addEventListener("click", async () => {
      clearCompanions();
      if (Backend.live) {
        try { await Backend.auth.signOut(); }
        catch { toast("登出失敗，請再試一次"); }
        return; // SIGNED_OUT 統一導頁，包含其他分頁登出的情況
      }
      setRoleKey("guest");
      location.replace("index.html");
    });
  },

  login() {
    const live = typeof Backend !== "undefined" && Backend.live;
    const key = "ym-login-return";
    let next = loginTarget(getParam("next"));
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) || "null");
      if (!getParam("next") && live && Backend.auth.loginCallback && Backend.auth.user && saved?.expires > Date.now()) next = loginTarget(saved.path);
      sessionStorage.removeItem(key);
    } catch {}
    const finishLogin = () => {
      $("#onboard-form")?.removeAttribute("data-dirty");
      try { sessionStorage.removeItem(key); } catch {}
      location.replace(next);
    };
    if (currentUser()) return finishLogin();
    const onboard = $("#onboard-form");
    onboard.addEventListener("submit", e => {
      for (const el of [$("#o-name"), $("#o-dept")]) {
        el.value = el.value.trim();
        if (!el.reportValidity()) { e.preventDefault(); e.stopImmediatePropagation(); return; }
      }
    });
    if (live) {
      // 正式版：Google 登入回來後，資料庫還沒有這個人的資料 → 顯示補資料畫面
      document.querySelectorAll(".preview-note").forEach(el => el.remove());
      const showForm = () => { $("#login-step").hidden = true; $("#profile-step").hidden = false; $("#o-email").value = Backend.auth.user.email || ""; $("#o-name").focus(); };
      if (Backend.auth.loginCallback && Backend.auth.user && Backend.auth.profileMissing) showForm();
      window.addEventListener("pageshow", e => {
        if (!e.persisted) return;
        onboard.reset();
        onboard.removeAttribute("data-dirty");
        $("#profile-step").hidden = true;
        $("#login-step").hidden = false;
      });
      $("#google-login").addEventListener("click", async () => {
        try { sessionStorage.setItem(key, JSON.stringify({ path: next, expires: Date.now() + 30 * 60000 })); } catch {}
        try { await Backend.auth.signIn(); } catch { toast("登入失敗，請稍後重試。"); }
      });
      $("#onboard-form").addEventListener("submit", async e => {
        e.preventDefault();
        const sidEl = $("#o-sid"); sidEl.value = normSid(sidEl.value);
        if (!e.target.reportValidity()) return;
        const btn = e.target.querySelector("button[type=submit]"); btn.disabled = true;
        let res;
        try { res = await Backend.auth.createProfile({ name: $("#o-name").value.trim(), sid: sidEl.value, dept: $("#o-dept").value.trim() });
        } catch { toast("連線中斷，請確認資料後重試"); return; }
        finally { btn.disabled = false; }
        if (!res.ok) { if (/學號/.test(res.message)) { sidEl.setCustomValidity(res.message); sidEl.reportValidity(); } else toast(`送出失敗：${res.message}`); return; }
        finishLogin();
      });
      return;
    }
    $("#google-login").addEventListener("click", () => {
      $("#login-step").hidden = true;
      $("#profile-step").hidden = false;
      $("#o-email").value = "yumyum.demo@gmail.com";
      $("#o-name").focus();
    });
    $("#onboard-form").addEventListener("submit", e => {
      e.preventDefault();
      const sidEl = $("#o-sid"), sid = normSid(sidEl.value);
      sidEl.value = sid;
      // 正式版由資料庫擋（學號唯一、格式檢查）；預覽版在這裡檢查
      if (sid && Store.all("users").some(u => u.id !== "u-general" && String(u.sid || "").toUpperCase() === sid)) sidEl.setCustomValidity("這個學號已經有人註冊了；如果是你的學號被別人用了，請聯絡幹部");
      if (!e.target.reportValidity()) return;
      Store.update("users", "u-general", { name: $("#o-name").value.trim(), sid, dept: $("#o-dept").value.trim(), email: $("#o-email").value });
      setRoleKey("general");
      finishLogin();
    });
  },

});
