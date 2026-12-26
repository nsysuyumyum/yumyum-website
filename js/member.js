/* =========================================================
   社員制度、社課報名、Profile
   目前是「預覽版」：登入狀態用畫面左下角的「預覽身分」切換，報名不會真的存檔或寄信。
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
const tiersFor = c => c.membersOnly ? TIERS.slice(0, 2) : TIERS; // 社員限定活動不開放非社員
const STAFF_NO_SIGNUP = "幹部不需要報名社課和活動，也不會算進名額。";
const hasSignup = c => c.type === "class" || !!c.signup;
const PHASE = {
  soon: { label: "即將開放報名", cls: "soon" },
  member: { label: "學期社員報名中", cls: "open" },
  single: { label: "單堂社員報名中", cls: "open" },
  general: { label: "開放非社員報名", cls: "public" },
  waiting: { label: "開放候補", cls: "soon" },
  full: { label: "額滿", cls: "closed" },
  done: { label: "已結束", cls: "closed" },
  info: { label: "活動", cls: "soon" },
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
const holdExpiry = r => new Date(new Date(r.createdAt).getTime() + HOLD_HOURS * 3600e3);
const holdExpired = r => r.status === "held" && holdExpiry(r).getTime() <= Date.now() + serverOffset;
const localIso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}T${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
const holdUntil = r => fmtDate(localIso(holdExpiry(r)));
// 正式版由資料庫處理（register_session 等函式會先取消逾期的保留）；預覽版在讀取報名資料前先處理
function expireHolds() {
  let n = 0;
  const live = typeof Backend !== "undefined" && Backend.live;
  Store.all("registrations").forEach(r => {
    if (!holdExpired(r)) return;
    r.status = "cancelled"; r.cancelReason = "expired"; n++;
    if (live) Backend.acceptLocal("registrations", r);   // 正式版由資料庫自己取消，這裡只更新畫面
  });
  if (n && !live) Store.save();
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

// 目前登入的帳號 id：正式版是 Google 登入的帳號，預覽版是左下角選的預覽身分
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
    const past = c && lastDate(c) < TODAY;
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
function NOW() {
  const d = new Date(Date.now() + serverOffset);
  return `${TODAY}T${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")}`;
}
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
  if (lastDate(c) < TODAY) return "done";
  if (!hasSignup(c)) return "info";
  // 沒有報名截止時間：開放後一直到上課，額滿為止
  let ph = "soon";
  tiersFor(c).forEach((t, i) => { if (openDate(c, i) <= NOW()) ph = t.role; });
  return ph;
}
const phaseIndex = c => tierIndex(phaseOf(c)); // soon/done → -1
const openSessions = c => c.sessions.filter(s => s.date >= TODAY);   // 已經上過的場次不能再報
function hasQueue(s) {
  if (typeof Backend !== "undefined" && Backend.live) return !!Backend.seats[s.id]?.has_waitlist;
  return Store.all("waitlist").some(w => w.sessionId === s.id && w.status === "waiting");
}
const onlyWait = (c, s) => c.mode !== "lottery" && (hasQueue(s) || remaining(s) <= 0);
const allFull = c => c.mode !== "lottery" && openSessions(c).length > 0 && openSessions(c).every(s => onlyWait(c, s));
/* 費用只有一個：單堂社員、非社員都付 fee；學期社員預設免費，勾「學期社員也收費」（memberPays）才付同樣金額
   （memberFee 只給舊的活動資料用） */
function feeFor(c, role) {
  if (role === "single" || role === "general") return c.fee || 0;
  if (role === "member") return c.memberPays ? (c.fee || 0) : c.type !== "class" ? (c.memberFee || 0) : 0;
  return 0;
}
// 社課頁的費用說明
function feeLine(c) {
  const who = c.membersOnly ? "單堂社員" : "單堂社員、非社員";
  const m = feeFor(c, "member");
  const member = c.memberPays ? "學期社員也收費" : m ? `學期社員 NT$${m}` : c.type === "class" ? "學期社員免費（已含在學期社費）" : "學期社員免費";
  return `費用：${c.memberPays ? `學期社員、${who}` : who} NT$${c.fee}${c.memberPays ? "" : `・${member}`}${c.membersOnly ? "・非社員不開放" : ""}・付費場次保留名額後繳費，幹部對帳後才完成報名`;
}
function taken(s) {
  // 正式版：列表直接使用名額統計，僅幹部管理單一活動時依本地名單即時計算
  if (typeof Backend !== "undefined" && Backend.live && (document.body.dataset.page !== "event-detail" || !Backend.canManage("operations")) && Backend.seats[s.id] != null) return Backend.seats[s.id].taken;
  return activeRegs().filter(r => r.sessionId === s.id).length;
}
function remaining(s) { return Math.max(0, (s.capacity || 0) - taken(s)); }
function upcomingClasses() { return allClasses().filter(c => phaseOf(c) !== "done").sort((a, b) => firstDate(a).localeCompare(firstDate(b))); }
function pastClasses() { return allClasses().filter(c => phaseOf(c) === "done").sort((a, b) => firstDate(b).localeCompare(firstDate(a))); }

function classCard(c) {
  const f = firstDate(c), d = new Date((f === NO_DATE ? TODAY : f) + "T00:00:00");
  const p0 = phaseOf(c);
  const ph = PHASE[tierIndex(p0) >= 0 && allFull(c) ? (openSessions(c).some(hasQueue) ? "waiting" : "full") : p0];   // 開放中但所有場次都滿了就顯示「額滿」

  return `<a class="event-card" href="event-detail.html?id=${encodeURIComponent(c.id)}">
    ${f === NO_DATE ? `<div class="event-date"><div class="m">TBA</div><div class="d" style="font-size:1.1rem">未定</div></div>`
      : `<div class="event-date"><div class="m">${MONTH[d.getMonth()]}</div><div class="d">${d.getDate()}</div><div class="w">週${WEEK[d.getDay()]}</div></div>`}
    <div class="event-info"><span class="badge ${esc(c.type)}">${c.type === "class" ? "社課" : "活動"}</span>${c.membersOnly ? ` <span class="badge only-member">社員限定</span>` : ""}${c.sessions.length > 1 ? ` <span class="badge">${c.sessions.length} 個場次</span>` : ""}
      <h3>${esc(c.title)}</h3>${sessionTable(c, false, true)}</div>
    <span class="event-status ${ph.cls}">${ph.label}</span>
  </a>`;
}

/* ---------- 社課詳細頁 ---------- */
const sessionSummary = s => [fmtDate(s.date), esc(s.time || ""), esc(s.place || "")].filter(Boolean).join(" · ");

function sessionTable(c, showRemain, compact = false) {
  if (!c.sessions.length) return '<div class="form-hint">場次未定</div>';
  return `<div class="schedule-list">${c.sessions.map(s => `
    <div class="schedule-line">
      <span><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v5m10-5v5M3 11h18"/></svg>${fmtDate(s.date)}　${esc(s.time || "時間待定")}</span>
      <span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22S4 14 4 10a8 8 0 1 1 16 0c0 4-8 12-8 12Z"/><circle cx="12" cy="10" r="3"/></svg>${esc(s.place || "地點待定")}</span>
      ${!compact && hasQueue(s) ? '<div class="session-seats">候補中・僅開放排隊</div>' : !compact && s.capacity ? `<div class="session-seats">${showRemain ? `剩 <b data-left="${esc(s.id)}">${remaining(s)}</b> 位` : `名額 ${s.capacity} 位`}</div>` : ""}
    </div>`).join("")}</div>`;
}

function regForm(c, user, role) {
  const fee = feeFor(c, role), lottery = c.mode === "lottery";
  const opts = openSessions(c).filter(s => !onlyWait(c, s)).map(s => {
    const left = remaining(s);
    return `<label class="session-pick" data-pick="${esc(s.id)}"><input type="radio" name="session" value="${esc(s.id)}" required>
      <span><b>${sessionSummary(s)}</b></span><em>${lottery ? `名額 ${s.capacity} 位` : `<span data-left="${esc(s.id)}">剩 ${left} 位</span>`}</em></label>`;
  }).join("");
  return `<form id="reg-form" class="reg-form" data-mode="${lottery ? "lottery" : "first"}">
    <div class="form-row"><label>選擇場次<span class="req">*</span></label><div class="session-picks">${opts}</div></div>
    <p class="form-hint" style="margin-bottom:12px">${lottery
      ? `🎲 這${c.type === "class" ? "堂社課" : "個活動"}採<b>登記後抽籤</b>：期間內登記就好，不用搶。幹部抽籤時依身分順序抽，抽中後 ${HOLD_HOURS} 小時內完成報名${fee ? "與匯款" : ""}。`
      : `選好場次送出就先<b>保留名額</b>，${HOLD_HOURS} 小時內${fee ? `匯款（NT$${fee}）並填共同參與人、末五碼送出` : "填共同參與人送出"}，逾期自動取消、需要重新報名。`}</p>
    <button class="btn" type="submit" id="reg-submit" style="width:100%;justify-content:center">${lottery ? "登記抽籤 →" : "保留名額 →"}</button>
    <div class="reg-msg" id="reg-msg" role="status" aria-live="polite"></div>
  </form>`;
}

function countdownHTML(target) {
  return `<div class="countdown" data-target="${target}"><span>距離開放還有</span><b class="cd-time">--:--:--</b></div>`;
}

/* 匯款時間欄位（報名、學期社費共用）：日期不自動帶入（點日期框時月曆停在今天）、不能選未來；時、分各打 2 位數字（24 小時制） */
function transferTimeField(id) {
  return `<div class="form-row"><label for="${id}-date">匯款時間<span class="req">*</span></label>
    <div class="transfer-time">
      <input id="${id}-date" name="transferDate" type="date" max="${TODAY}" required aria-label="匯款日期">
      <span class="hm-group"><input name="transferHour" class="transfer-hm" inputmode="numeric" maxlength="2" autocomplete="off" required pattern="([01][0-9]|2[0-3])" placeholder="時" title="00–23，2 位數字" aria-label="匯款時（24 小時制，00–23）"><span>:</span>
      <input name="transferMinute" class="transfer-hm" inputmode="numeric" maxlength="2" autocomplete="off" required pattern="[0-5][0-9]" placeholder="分" title="00–59，2 位數字" aria-label="匯款分（00–59）"></span>
    </div>
    <span class="form-hint">請選匯款日期（點日期框會停在今天）；時、分各打 2 位數字（24 小時制，例如晚上 9 點 5 分打 21 和 05）</span></div>`;
}
// 讀出 "YYYY-MM-DD HH:MM"；沒填完或格式不對回傳空字串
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
  const msg = el.id === "o-sid" ? SID_MSG : INVALID_MSG[el.name]; if (msg) el.setCustomValidity(msg);
}, true);

const fmtTransfer = t => t ? `${fmtDate(t.slice(0, 10))} ${t.slice(11, 16)}` : "";

function regResultHTML(c, reg, user) {
  const s = c.sessions.find(x => x.id === reg.sessionId) || {};
  const st = REG_STATUS[reg.status];
  if (!st) return "<p>報名狀態待確認，請重新整理。</p>";
  const when = `<b>${sessionSummary(s)}</b>`;
  const fee = reg.fee ?? feeFor(c, user.role);
  const head = `<p><span class="event-status ${st.cls}">${st.label}</span></p>`;
  if (reg.status === "held") {
    return `${head}<p style="margin-top:10px">已為你保留 ${when} 的名額！${fee ? "完成匯款後填下面的資料送出，幹部對帳完成才算報名成功。" : "再填一下共同參與人送出，就完成報名。"}</p>
      ${fee ? bankInfo(fee, holdUntil(reg)) : ""}
      <form id="done-form" class="reg-form" style="margin-top:14px" data-reg="${esc(reg.id)}">
        <div class="form-row"><label for="friends">共同參與人</label>
          <input id="friends" name="friends" value="${esc(reg.friends || "")}" placeholder="想同組的人：姓名或學號，多人用頓號隔開；沒有可以空白">
          <span class="form-hint">對方也報名同一個場次的話，會排在同一組</span></div>
        ${fee ? `<div class="form-row"><label for="last5">匯款帳號末五碼<span class="req">*</span></label>
          <input id="last5" name="last5" inputmode="numeric" pattern="[0-9]{5}" maxlength="5" required placeholder="5 位數字，例如 12345" title="5 位阿拉伯數字" autocomplete="off">
          <span class="form-hint">只能填 5 位阿拉伯數字；請在匯款完成後再送出，幹部會用末五碼對帳</span></div>
        ${transferTimeField("reg-transfer")}` : ""}
        <p class="form-hint" style="margin-bottom:12px">請於 <b>${holdUntil(reg)}</b> 前送出（保留名額後 ${HOLD_HOURS} 小時），逾期會自動取消，需要重新報名。食材份量依報名人數準備，報名了請務必出席 🙏</p>
        <button class="btn" type="submit" id="done-submit" style="width:100%;justify-content:center">${fee ? "送出繳費資料，等待對帳 →" : "完成報名 →"}</button>
        <div class="reg-msg" id="done-msg" role="status" aria-live="polite"></div>
      </form>`;
  }
  if (reg.status === "reviewing") {
    return `${head}<p style="margin-top:10px"><b>尚未完成報名。</b>已保留 ${when} 的名額，請勿重複匯款。幹部確認收款後才會顯示報名成功並寄出確認信。</p>
      <div class="recipe-note" style="margin-top:12px">匯款帳號末五碼：<b>${esc(reg.last5)}</b>${reg.transferAt ? `　匯款時間：<b>${fmtTransfer(reg.transferAt)}</b>` : ""}　金額：NT$${fee}${reg.friends ? `<br>共同參與人：${esc(reg.friends)}` : ""}</div>
      <p class="form-hint" style="margin-top:10px">資料填錯或需要更改場次，請聯絡幹部。</p>`;
  }
  return `${head}<p style="margin-top:10px">你報名的場次：${when}${reg.group ? `，分在第 <b>${esc(reg.group)}</b> 組` : ""}</p>
    ${reg.friends ? `<p class="form-hint" style="margin-top:6px">共同參與人：${esc(reg.friends)}</p>` : ""}
    <p class="form-hint" style="margin-top:10px">請留意信箱中的報名確認信。需要更改場次請聯絡幹部。</p>`;
}

// 之前保留的名額逾期被取消：在報名區上方提醒
function actionBox(c, user) {
  const html = actionBoxInner(c, user);
  const expired = user && !user.registrations.some(r => r.classId === c.id) &&
    Store.all("registrations").some(r => r.classId === c.id && r.userId === user.id && r.cancelReason === "expired");
  return expired && phaseOf(c) !== "done"
    ? `<p class="reg-msg" style="margin:0 0 12px"><b>你之前保留的名額超過 ${HOLD_HOURS} 小時沒有完成，已自動取消，請重新報名。</b></p>${html}` : html;
}
function actionBoxInner(c, user) {
  const ph = phaseOf(c);
  const reg = user && user.registrations.find(r => r.classId === c.id);
  if (!hasSignup(c)) return `<p>這是社團活動，不需要報名，歡迎直接來現場！</p>`;
  if (reg?.status === "reviewing") return regResultHTML(c, reg, user);
  if (ph === "done") return `<p>${c.type === "class" ? "這堂社課" : "這個活動"}已經結束囉，期待下一次！</p>`;
  if (user && user.role === "staff") return `<p>${STAFF_NO_SIGNUP}</p><p class="form-hint" style="margin-top:8px">參與名單、對帳和分組請用下方的幹部工具。</p>`;
  if (!c.sessions.length) return `<p>場次還沒公布，敬請期待！</p>`;
  if (reg) return regResultHTML(c, reg, user);
  if (!user) return `<p>報名需要先登入。</p><p style="margin-top:14px"><a class="btn" href="login.html">用 Google 登入 →</a></p>`;
  const entry = Store.all("lottery").find(e => e.classId === c.id && e.userId === user.id);
  if (entry) {
    const s = c.sessions.find(x => x.id === entry.sessionId) || {};
    return entry.result === "lost" ? `<p><span class="event-status closed">未抽中</span></p><p style="margin-top:10px">很可惜這次沒抽中 ${sessionSummary(s)} 場次，下次再試試！</p>`
      : `<p><span class="event-status soon">已登記抽籤</span></p><p style="margin-top:10px">你登記了 <b>${sessionSummary(s)}</b>，截止後抽籤，結果會寄信通知並顯示在這裡。</p>`;
  }
  const waiting = Store.all("waitlist").find(w => w.classId === c.id && w.userId === user.id && w.status === "waiting");
  if (waiting) {
    const pos = Store.all("waitlist").filter(w => w.sessionId === waiting.sessionId && w.status === "waiting" && w.createdAt <= waiting.createdAt).length;
    const s = c.sessions.find(x => x.id === waiting.sessionId) || {};
    return `<p><span class="event-status soon">候補中</span></p><p style="margin-top:10px">你在 <b>${sessionSummary(s)}</b> 場次的候補名單，目前第 <b>${pos}</b> 位。有名額釋出時幹部會幫你遞補，並寄信通知。</p>`;
  }
  const role = user.role, my = tierIndex(role), now = phaseIndex(c);
  if (c.membersOnly && role === "general") {
    return `<p>這是<b>社員限定活動</b>，只開放學期社員和單堂社員報名。</p>
      <p class="form-hint" style="margin-top:8px">學期初申請學期社員，有申請但沒抽中也會成為單堂社員，就能報名社員限定活動的剩餘名額。</p>`;
  }
  if (my > now) {
    const at = openDate(c, my);
    return `<p>你是 <b>${ROLE[role].label}</b>，報名時間是 <b>${fmtDate(at)}</b> 起。</p>
      ${countdownHTML(at)}
      <p class="form-hint" style="margin-top:8px">開放順序：${tiersFor(c).map(t => t.label).join(" → ")}，名額是前面報名後剩下的位子${c.mode === "lottery" ? "（這次採登記後抽籤，不用搶）" : "，先報先贏"}。時間到按鈕會自動出現，不用重新整理。</p>`;
  }
  const blocked = openSessions(c).filter(s => onlyWait(c, s));
  if (blocked.length && blocked.length === openSessions(c).length) return waitlistBox(c, null, blocked);
  const intro = role === "member" && c.type === "class" ? "學期社員可優先報名，每堂課都要自行報名，未報名不保留名額。"
    : role === "member" ? "你是學期社員，有這個活動的報名資格！" : "";
  return `${intro ? `<p style="margin-bottom:14px">${intro}</p>` : ""}${regForm(c, user, role)}${blocked.length ? waitlistBox(c, null, blocked) : ""}`;
}

function waitlistBox(c, sessionId, sessions = openSessions(c).filter(s => s.id === sessionId || onlyWait(c, s))) {
  return `<p><b>以下場次僅開放候補</b>。名額釋出後，幹部會依身分及排隊順序遞補。候補名單清空且仍有空位時才開放直接報名。</p>
    <form id="wait-form" class="reg-form" style="margin-top:12px">
      <div class="form-row"><label>候補場次</label><select name="session">${sessions.map(s => `<option value="${esc(s.id)}" ${s.id === sessionId ? "selected" : ""}>${sessionSummary(s)}</option>`).join("")}</select></div>
      <button class="btn outline" type="submit" style="width:100%;justify-content:center">加入候補 →</button>
      <div class="reg-msg" id="wait-msg" role="status" aria-live="polite"></div>
    </form>`;
}

const REG_MSG = {
  login_required: "請先登入",
  profile_incomplete: "請先到 Profile 補上學號",
  not_open: "還沒到你的報名時間",
  expired: `超過 ${HOLD_HOURS} 小時沒有完成，名額已自動取消，請重新報名`,
  session_over: "這個場次已經結束了",
  members_only: "這是社員限定活動",
  already_registered: "你已經報名過這堂了",
  already_waiting: "你已經在候補名單裡了",
  already_entered: "你已經登記過抽籤了",
  not_found: "找不到這個場次，請重新整理",
  use_lottery: "這次採抽籤，請重新整理頁面",
  last5_required: "請填寫匯款帳號末五碼（5 位數字）",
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

function bankInfo(fee, until) {
  return `<div class="recipe-note" style="margin-top:12px"><strong>匯款資訊</strong>${fee ? `（NT$${fee}）` : ""}<br>
    ${BANK.bank}　${BANK.account}<br>戶名：${BANK.name}<br>備註：${BANK.memo}
    ${until ? `<br><b>請於 ${until} 前匯款並送出末五碼，逾期自動取消</b>` : ""}</div>`;
}

/* ---------- 權益對照 ---------- */
function benefitsHTML(only) {
  const list = only ? BENEFITS.filter(b => b.role === only) : BENEFITS;
  return `<div class="benefits ${only ? "one" : ""}">${list.map(b => `
    <div class="benefit-card role-${b.role}">
      <h4>${b.name}</h4>
      <p class="benefit-fee">💲 ${b.fee}</p>
      <ul>${b.items.map(([ok, t]) => `<li class="${ok ? "yes" : "no"}"><span>${ok ? "⭕️" : "✖️"}</span>${t}</li>`).join("")}</ul>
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
  bar.querySelector("select").addEventListener("change", e => { setRoleKey(e.target.value); location.reload(); });
}

/* ---------- 報名互動 ---------- */
function bindRegistration(c, user) {
  const rerender = () => PAGES["event-detail"]();
  const form = $("#reg-form");
  if (form) form.addEventListener("submit", async e => {
    e.preventDefault();
    if (!form.reportValidity()) return;
    const btn = $("#reg-submit"), msg = $("#reg-msg");
    if (btn.disabled) return;
    btn.disabled = true;
    const label = btn.textContent;
    btn.innerHTML = `<span class="spinner"></span> 處理中，請不要關閉頁面…`;
    msg.textContent = "";
    form.dataset.rid = form.dataset.rid || newRequestId();   // 同一次送出（含重試）用同一個編號
    const sid = form.session.value;
    let res;
    try {
      res = await callWithRetry(() => form.dataset.mode === "lottery" ? Api.lotteryEnter(sid, form.dataset.rid) : Api.register(sid, form.dataset.rid));
    } catch {
      btn.disabled = false; btn.textContent = label;
      msg.innerHTML = `<b>網路不穩，報名沒有送出</b>，請再按一次（不會重複報名）。`;
      return;
    }
    if (res.ok) { refreshSeats(c); rerender(); typeof toast === "function" && toast(res.code === "entered" ? "已登記抽籤" : "已保留名額，請完成下一步"); return; }
    if (res.code === "waitlist_only") { await refreshSeats(c); rerender(); return; }
    if (res.code === "full") {
      form.dataset.rid = "";   // 換場次是新的報名
      const others = (res.others || []).filter(o => o.left > 0);
      refreshSeats(c);
      if (!others.length) { $("#action-box").innerHTML = waitlistBox(c, sid); bindWaitlist(c); return; }
      btn.disabled = false; btn.textContent = label;
      msg.innerHTML = `<b>這個場次剛好額滿了</b>，其他場次還有位子：${others.map(o => { const s = c.sessions.find(x => x.id === o.session_id); return `${sessionSummary(s)} 剩 ${o.left} 位`; }).join("、")}。選好後再按一次。
        <button type="button" class="view-more" id="go-wait">或排這個場次的候補 →</button>`;
      $("#go-wait").addEventListener("click", () => { $("#action-box").innerHTML = waitlistBox(c, sid); bindWaitlist(c); });
      return;
    }
    if (["already_registered", "duplicate_request", "not_open"].includes(res.code)) { rerender(); return; }
    btn.disabled = false; btn.textContent = label;
    msg.innerHTML = `<b>${REG_MSG[res.code] || "報名失敗，請再試一次"}</b>`;
  });
  bindWaitlist(c);
  bindCompletion(c);
}

function bindCompletion(c) {
  const f = $("#done-form");
  if (!f) return;
  f.addEventListener("submit", async e => {
    e.preventDefault();
    if (!f.reportValidity()) return;
    const btn = $("#done-submit"), msg = $("#done-msg");
    if (btn.disabled) return;
    btn.disabled = true;
    const label = btn.textContent;
    btn.innerHTML = `<span class="spinner"></span> 送出中…`;
    let res;
    try { res = await callWithRetry(() => Api.complete(f.dataset.reg, f.friends.value.trim(), f.last5 ? f.last5.value.trim() : "", readTransferTime(f))); }
    catch { btn.disabled = false; btn.textContent = label; msg.innerHTML = "<b>網路不穩，沒有送出</b>，請再按一次。"; return; }
    if (res.ok || res.code === "expired") {
      PAGES["event-detail"]();
      const box = $("#action-box");
      if (box) {
        box.tabIndex = -1;
        box.focus({ preventScroll: true });
        box.scrollIntoView({ block: "center" });
      }
      return;
    }   // 逾期：重畫後會看到提醒和報名表
    btn.disabled = false; btn.textContent = label;
    msg.innerHTML = `<b>${REG_MSG[res.code] || "送出失敗，請再試一次"}</b>`;
  });
}

function bindWaitlist(c) {
  const f = $("#wait-form");
  if (!f) return;
  f.addEventListener("submit", async e => {
    e.preventDefault();
    if (!f.reportValidity()) return;
    const b = f.querySelector("button");
    b.disabled = true; b.innerHTML = `<span class="spinner"></span> 處理中…`;
    let res;
    try { res = await callWithRetry(() => Api.joinWaitlist(f.session.value)); }
    catch { b.disabled = false; b.textContent = "加入候補 →"; $("#wait-msg").textContent = "網路不穩，請再試一次"; return; }
    if (res.ok) { PAGES["event-detail"](); return; }
    if (res.code === "seat_available") { await refreshSeats(c); PAGES["event-detail"](); return; }
    b.disabled = false; b.textContent = "加入候補 →";
    $("#wait-msg").innerHTML = `<b>${REG_MSG[res.code] || "失敗，請再試一次"}</b>`;
  });
}

// 倒數：時間到自動顯示報名表，不用重新整理
let countdownTimer = null;
function startCountdowns(c) {
  clearInterval(countdownTimer);
  const els = document.querySelectorAll(".countdown");
  if (!els.length) return;
  const tick = () => {
    let reached = false;
    els.forEach(el => {
      const target = toDate(el.dataset.target).getTime();
      const now = toDate(NOW()).getTime();
      let left = Math.max(0, Math.floor((target - now) / 1000));
      if (left === 0) reached = true;
      const d = Math.floor(left / 86400); left %= 86400;
      const h = String(Math.floor(left / 3600)).padStart(2, "0"), m = String(Math.floor(left % 3600 / 60)).padStart(2, "0"), s = String(left % 60).padStart(2, "0");
      el.querySelector(".cd-time").textContent = `${d ? `${d} 天 ` : ""}${h}:${m}:${s}`;
    });
    if (reached) { clearInterval(countdownTimer); setTimeout(() => PAGES["event-detail"](), 300 + Math.random() * 700); }
  };
  tick();
  countdownTimer = setInterval(tick, 1000);
}

// 剩餘名額：每 15～25 秒更新一次（時間錯開，避免大家同時查詢）；分頁在背景時暫停
let seatTimer = null;
async function refreshSeats(c) {
  try {
    const availability = () => openSessions(c).map(s => hasQueue(s) ? "queue" : remaining(s) ? "open" : "full").join();
    const before = availability();
    const rows = await Api.seatCounts(c.id);
    if (before !== availability() && ($("#reg-form") || $("#wait-form")) && !$("#action-box button:disabled")) {
      PAGES["event-detail"]();
      return;
    }
    rows.forEach(r => {
      const left = Math.max(0, r.capacity - r.taken);
      document.querySelectorAll(`[data-left="${r.session_id}"]`).forEach(el => { el.textContent = el.tagName === "B" ? left : (left ? `剩 ${left} 位` : "額滿"); });
      const pick = document.querySelector(`[data-pick="${r.session_id}"]`);
      if (pick && pick.querySelector("[data-left]")) pick.classList.toggle("full", left <= 0);
    });
  } catch {}
}
function startSeatPolling(c) {
  clearTimeout(seatTimer);
  if (!hasSignup(c) || ["done", "info"].includes(phaseOf(c))) return;
  const loop = () => { seatTimer = setTimeout(async () => { if (!document.hidden) await refreshSeats(c); loop(); }, 15000 + Math.random() * 10000); };
  loop();
}

/* ---------- 頁面 ---------- */
Object.assign(PAGES, {
  event() {
    $("#event-upcoming").innerHTML = upcomingClasses().map(classCard).join("") || `<p class="empty">目前沒有即將舉行的社課</p>`;
    $("#event-past").innerHTML = pastClasses().map(classCard).join("");
  },

  "event-detail"() {
    const c = findClass(getParam("id")) || upcomingClasses()[0] || allClasses()[0];
    if (!c) { $("#article").innerHTML = `<p class="empty">找不到這堂社課，可能已經被刪除。<a href="event.html" style="text-decoration:underline">回到社課列表</a></p>`; return; }
    const user = currentUser();
    const ph = phaseOf(c);
    document.title = `${c.title}｜${SITE.fullName}`;
    // 幹部：只留社課管理（內容由 staff.js 的 renderClassStaff 畫）
    if (user && user.role === "staff" && (!Store.live || Backend.canManage("operations"))) {
      clearInterval(countdownTimer); clearTimeout(seatTimer);
      $("#article").innerHTML = `<div id="staff-class"></div>`;
      return;
    }
    $("#article").innerHTML = `
      <div class="article-head"><div class="meta"><span class="badge ${esc(c.type)}">${c.type === "class" ? "社課" : "活動"}</span>${c.membersOnly ? `<span class="badge only-member">社員限定</span>` : ""}${(b => `<span class="event-status ${b.cls}">${b.label}</span>`)(PHASE[tierIndex(ph) >= 0 && allFull(c) ? (openSessions(c).some(hasQueue) ? "waiting" : "full") : ph])}</div>
        <h1>${esc(c.title)}</h1></div>
      ${sessionTable(c, ["single", "general"].includes(ph) || hasRole(user, "staff"))}
      <div class="detail-grid">
        <div class="cover-box">${coverHTML(c, "square")}</div>
        <div>${c.desc ? paras(c.desc) : ""}${c.fee && hasSignup(c) ? `<p class="form-hint" style="margin-top:8px">${feeLine(c)}</p>` : ""}</div>
      </div>
      ${c.media && c.media.length ? `<h3 class="sub-h">海報與附件</h3>${Media.gallery(c.media)}` : ""}
      <h3 class="sub-h">報名</h3><div class="action-box" id="action-box">${actionBox(c, user)}</div>
      <div id="staff-class"></div>`;

    bindMediaLightbox(c.media);
    bindRegistration(c, user);
    startCountdowns(c);
    startSeatPolling(c);
  },

  profile() {
    const user = currentUser();
    const el = $("#profile");
    if (!user) {
      el.innerHTML = `<div class="notice-box"><h3>請先登入</h3><p>登入後就能看到你的身分組和社課報名紀錄。</p><p style="margin-top:14px"><a class="btn" href="login.html">用 Google 登入 →</a></p></div>`;
      return;
    }
    const isMember = hasRole(user, "member");
    const isStaff = hasRole(user, "staff");
    const regs = user.registrations.map(r => {
      const c = findClass(r.classId);
      const s = c && c.sessions.find(x => x.id === r.sessionId);
      if (!c || !s) return "";
      const st = REG_STATUS[r.status];
      return `<a class="session-row" href="event-detail.html?id=${encodeURIComponent(c.id)}">
        <div class="session-date">${sessionSummary(s)}</div>
        <div class="session-meta"><b>${esc(c.title)}</b>${r.group ? `　第 ${r.group} 組` : ""}</div>
        <span class="event-status ${st.cls}">${st.label}</span></a>`;
    }).join("");
    el.innerHTML = `
      <div class="member-card">
        <div class="member-card-top"><span class="logo-text"><strong>${SITE.name}</strong><small>${SITE.enName}</small></span><span>${art("whisk").replace("<svg", '<svg width="34" height="34"')}</span></div>
        <div class="member-name">${esc(user.name)}</div>
        <div class="member-roles">${roleBadges(user)}</div>
        <div class="member-meta"><span>${esc(user.dept)}</span><span>學號 ${esc(user.sid)}</span><span>加入 ${esc(user.joined)}</span></div>
      </div>
      <div class="profile-grid${isStaff ? " single" : ""}">
        <div class="article" style="max-width:none">
          <h3 class="sub-h" style="margin-top:0">身分組</h3>
          ${isStaff
            ? `<p>你是 <b>${esc(user.staffTitle || "幹部")}</b>，不需要報名社課和活動、也不佔名額，可依職務使用管理工具。</p><div id="staff-access" class="notice-box"></div>`
            : isMember
            ? `<p>你是本學期的 <b>學期社員</b>，每堂社課都有保留名額，在學期社員報名期間選場次就好。</p>
               <p style="margin-top:8px">學期社費：${{ paid: `<span class="event-status open">已繳清</span>`, reviewing: `<span class="event-status soon">已匯款・待對帳</span>` }[user.feeStatus] || `<span class="event-status soon">待繳費</span>`}
               ${user.feeStatus === "paid" ? "" : `<a class="view-more" href="membership.html" style="margin-left:8px">${user.feeStatus === "reviewing" ? "查看" : "去繳費"} →</a>`}</p>`
            : user.role === "single"
            ? `<p>你是 <b>單堂社員</b>（本學期有申請學期社員）。每堂社課在學期社員之後、非社員之前開放給你報名，繳單堂費用。</p>`
            : isReconciling() || (["open", "closed"].includes(roundState()) && user.savedRole !== "general")
            ? `<p>學期社員名單還沒定案，大家的身分都暫時是 <b>非社員</b>，定案後才會換成新的身分組。</p>
               <p style="margin-top:8px"><a class="view-more" href="membership.html">前往成為社員 →</a></p>`
            : `<p>你目前是 <b>非社員</b>，可以在社課開放非社員報名時報名單堂。</p>
               <p class="form-hint" style="margin-top:8px">學期社員每學期初在 <a href="membership.html" style="text-decoration:underline">成為社員</a> 開放申請，有申請但沒抽中也會成為單堂社員，可以比非社員早報名。</p>`}
          ${user.role !== "staff" ? `<div style="margin-top:14px">${benefitsHTML(user.role)}</div>` : ""}
          ${hasRole(user, "staff") ? `<h3 class="sub-h">幹部功能</h3>
            <p>以幹部身分瀏覽網站時，每一頁都會出現 <b>✎ 編輯</b> 按鈕：公告、社課與參與名單、活動相簿、食譜、成為社員（申請與公布結果）、關於我們都直接在該頁修改。</p>
            <p style="margin-top:12px"><a class="btn" href="members.html">會員名單 →</a></p><p class="form-hint" style="margin-top:6px">所有會員的資料與身分組</p>` : ""}
        </div>
        ${isStaff ? "" : `<div class="article" style="max-width:none">
          <h3 class="sub-h" style="margin-top:0">我的社課</h3>
          ${regs ? `<div class="session-list">${regs}</div>` : `<p class="empty" style="padding:20px">還沒有報名紀錄，<a href="event.html" style="color:var(--caramel-dark)">去看看社課 →</a></p>`}
        </div>`}
      </div>
      <p class="form-hint" style="text-align:center;margin-top:20px"><button class="view-more" id="logout" type="button">登出</button></p>`;
    if (isStaff && Store.live) renderStaffAccess($("#staff-access"));
    $("#logout").addEventListener("click", async () => {
      if (typeof Backend !== "undefined" && Backend.live) await Backend.auth.signOut(); else setRoleKey("guest");
      location.href = "index.html";
    });
  },

  login() {
    const live = typeof Backend !== "undefined" && Backend.live;
    if (currentUser()) { location.href = "profile.html"; return; }
    if (live) {
      // 正式版：Google 登入回來後，資料庫還沒有這個人的資料 → 顯示補資料畫面
      document.querySelectorAll(".preview-note").forEach(el => el.remove());
      const showForm = () => { $("#login-step").hidden = true; $("#profile-step").hidden = false; $("#o-email").value = Backend.auth.user.email || ""; $("#o-name").focus(); };
      if (Backend.auth.user && Backend.auth.profileMissing) showForm();
      $("#google-login").addEventListener("click", async () => {
        try { await Backend.auth.signIn(); } catch { toast("登入失敗，請稍後重試。"); }
      });
      $("#onboard-form").addEventListener("submit", async e => {
        e.preventDefault();
        const sidEl = $("#o-sid"); sidEl.value = normSid(sidEl.value);
        if (!e.target.reportValidity()) return;
        const btn = e.target.querySelector("button[type=submit]"); btn.disabled = true;
        const res = await Backend.auth.createProfile({ name: $("#o-name").value.trim(), sid: sidEl.value, dept: $("#o-dept").value.trim() });
        btn.disabled = false;
        if (!res.ok) { if (/學號/.test(res.message)) { sidEl.setCustomValidity(res.message); sidEl.reportValidity(); } else toast(`送出失敗：${res.message}`); return; }
        location.href = "profile.html";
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
      location.href = "profile.html";
    });
  },

});

/* 首頁：近期社課 */
const _home = PAGES.home;
PAGES.home = function () {
  _home();
  $("#home-events").innerHTML = upcomingClasses().slice(0, 2).map(classCard).join("") || `<p class="empty">目前沒有即將舉行的社課</p>`;
};
// 只在個人頁面按下按鈕後建立 TOTP，密鑰不寫入本機儲存。
function renderStaffAccess(box) {
  const labels = { content: "內容編輯", operations: "社務管理", both: "內容編輯與社務管理" };
  if (Backend.scope !== "mfa") {
    box.textContent = labels[Backend.scope] ? "已完成雙因素驗證，可使用" + labels[Backend.scope] + "工具。" : "尚未指派管理權限，請聯絡社團管理員。";
    return;
  }
  const start = document.createElement("button");
  start.type = "button";
  start.className = "btn";
  start.textContent = "設定或驗證身分驗證器";
  const status = document.createElement("p");
  status.setAttribute("role", "status");
  box.replaceChildren(start, status);
  start.onclick = async () => {
    start.disabled = true;
    status.textContent = "正在載入驗證方式…";
    try {
      await Backend.refreshed;
      const mfa = Backend.client.auth.mfa;
      const list = await mfa.listFactors();
      if (list.error) throw list.error;
      const form = document.createElement("form");
      const select = document.createElement("select");
      select.setAttribute("aria-label", "身分驗證器");
      const factors = list.data.totp.filter(f => f.status === "verified");
      if (factors.length) {
        factors.forEach((f, i) => select.add(new Option(f.friendly_name || "驗證器 " + (i + 1), f.id)));
        if (factors.length > 1) form.append(select);
        status.textContent = "請輸入身分驗證器顯示的六位數驗證碼。";
      } else {
        const result = await mfa.enroll({ factorType: "totp", issuer: "NSYSU YumYum" });
        if (result.error) throw result.error;
        select.add(new Option("新驗證器", result.data.id));
        const qr = document.createElement("img");
        qr.alt = "身分驗證器綁定 QR Code";
        qr.width = 200;
        qr.src = result.data.totp.qr_code;
        status.textContent = "用身分驗證器掃描下圖，再輸入六位數驗證碼。請勿分享此圖。";
        form.append(qr, document.createElement("br"));
      }
      const code = document.createElement("input");
      code.inputMode = "numeric";
      code.autocomplete = "one-time-code";
      code.pattern = "[0-9]{6}";
      code.maxLength = 6;
      code.required = true;
      code.setAttribute("aria-label", "六位數驗證碼");
      const submit = document.createElement("button");
      submit.className = "btn";
      submit.textContent = "確認驗證";
      form.append(code, submit);
      form.onsubmit = async event => {
        event.preventDefault();
        if (submit.disabled) return;
        submit.disabled = true;
        try {
          const result = await mfa.challengeAndVerify({ factorId: select.value, code: code.value });
          if (result.error) throw result.error;
          box.replaceChildren();
          location.reload();
        } catch {
          status.textContent = "驗證失敗，請確認時間與驗證碼後重試。";
          code.value = "";
          submit.disabled = false;
          code.focus();
        }
      };
      start.replaceWith(form);
      code.focus();
    } catch {
      start.disabled = false;
      status.textContent = "無法載入驗證器。請稍後重試或聯絡管理員。";
    }
  };
}
