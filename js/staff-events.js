/* ---------- 社課頁的幹部區 ---------- */
// 既有場次沿用原 ID，刪除仍走場次管理的報名檢查。新增列只在送出時寫入。
function setupSlots(container, existing) {
  const refresh = () => [...container.children].forEach((row, i) => {
    row.querySelector("legend").textContent = `場次 ${i + 1}`;
    const remove = row.querySelector("[data-remove-slot]");
    if (remove) remove.hidden = container.children.length < 2;
  });
  const clearErrors = () => container.querySelectorAll("input").forEach(input => input.setCustomValidity(""));
  container.addEventListener("input", clearErrors);
  function append(s = {}) {
    const row = document.createElement("fieldset");
    row.className = "schedule-slot";
    row.dataset.id = s.id || "";
    const range = s.time?.match(/^([01]\d|2[0-3]):([0-5]\d)\s*[-–—~～]\s*([01]\d|2[0-3]):([0-5]\d)$/);
    const times = (s.id || s.time) && !range
      ? `<label class="legacy-time">時間<input data-time required value="${esc(s.time || "")}" placeholder="17:30–20:30"></label>`
      : `<label>開始<input data-start type="time" required value="${range ? range[1]+":"+range[2] : "17:30"}"></label>
         <label>結束<input data-end type="time" required value="${range ? range[3]+":"+range[4] : "20:30"}"></label>`;
    row.innerHTML = `<legend></legend><div class="slot-fields">
      <label class="slot-date">日期<input data-date type="date" required value="${esc(s.date ?? inDays(7))}"></label>
      ${times}
      <label class="slot-place">地點<input data-place placeholder="例：CM1037" value="${esc(s.place || "")}" ${s.id && !s.place ? "" : "required"}></label>
      <label>名額<input data-capacity type="number" required min="0" max="2147483647" value="${esc(s.capacity ?? 24)}"></label>
      </div>${s.id ? "" : '<button class="view-more" type="button" data-remove-slot>移除此場次</button>'}`;
    row.querySelector("[data-remove-slot]")?.addEventListener("click", () => {
      if (container.children.length > 1) { row.remove(); clearErrors(); refresh(); }
    });
    container.append(row);
    refresh();
    return row;
  }
  if (existing.length) existing.forEach(append); else append();
  container.parentElement.querySelector("[data-more-slot]").onclick = () => {
    const last = container.lastElementChild;
    const row = append({ date: last.querySelector("[data-date]").value, capacity: last.querySelector("[data-capacity]").value || 24 });
    row.querySelector("[data-date]").focus();
  };
  return () => {
    const sessions = [];
    for (const row of container.children) {
      const field = key => row.querySelector("[data-" + key + "]");
      const invalid = (input, msg) => { input.setCustomValidity(msg); input.reportValidity(); return null; };
      const date = field("date").value, place = field("place").value.trim();
      const start = field("start")?.value, end = field("end")?.value;
      if (start && end <= start) return invalid(field("end"), "結束時間須晚於開始時間");
      if (field("place").required && !place) return invalid(field("place"), "請填寫場次地點");
      const time = start ? start + "–" + end : field("time").value.trim();
      if (sessions.some(s => s.date === date && s.time === time && s.place === place))
        return invalid(field("place"), "這組日期、時間與地點已新增");
      sessions.push({ id: row.dataset.id || "s" + crypto.randomUUID(), date, time, place, capacity: +field("capacity").value });
    }
    return sessions.sort((a,b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
  };
}
const CLASS_FIELDS = [
  { key: "roundId", label: "所屬學期", type:"select", options:[["","未分類"], ...staffRounds().map(r=>[r.id,r.semester])] },
  { key: "title", label: "名稱", required: true },
  { key: "sessions", label: "時間與地點", type: "sessions", hint: "每組為一個獨立報名場次，時間採台灣時間。" },
  { key: "desc", label: "介紹", type: "textarea", rows: 3 },
  { key: "memberOpen", label: "① 學期社員開始報名", type: "datetime-local", required: true },
  { key: "singleOpen", label: "② 單堂社員開始報名", type: "datetime-local", required: true },
  { key: "publicOpen", label: "③ 非社員開始報名", type: "datetime-local", hint: "建議錯開時間（例如晚上 9 點）；每一級從開放時間起可以報名，前面的人也還能繼續報" },
  { key: "fee", label: "費用", type: "number", required: true },
  { key: "payers", label: "收費對象", type: "payers" },
  { key: "media", label: "社課海報、圖片或 PDF（第一張當封面）", type: "media", frame: "square" },
];
/* ---------- 簽到表 PDF（A4，每個場次一頁；每列兩組，每人一格名字＋一格簽名） ----------
   用 canvas 畫好每一頁，再包成 PDF（每頁一張圖），不需要外部套件，列印用 */
function groupsOf(regs) {
  const map = new Map();
  regs.forEach(r => { const k = r.group ? String(r.group) : ""; if (!map.has(k)) map.set(k, []); map.get(k).push(r); });
  return [...map.entries()].sort((a, b) => (a[0] === "") - (b[0] === "") || (+a[0] || 0) - (+b[0] || 0) || a[0].localeCompare(b[0]))
    .map(([k, list]) => ({ label: k ? `第 ${k} 組` : "未分組", names: list.map(r => r.name || "") }));
}
// 先顯示簽到表，確認後再下載 PDF
function showSignin(pages, name) {
  const wrap = document.createElement("div");
  wrap.className = "modal";
  wrap.innerHTML = `<div class="modal-box signin-box" role="dialog" aria-label="簽到表">
    <div class="modal-head"><h3>簽到表（${pages.length} 頁）</h3><button class="icon-btn" data-close type="button" aria-label="關閉">✕</button></div>
    <p class="form-hint">確認名單和分組沒問題再下載 PDF 列印（A4）。要調整分組，關掉後在名單裡改組別或重新產生分組，再按一次「簽到表」。</p>
    <div class="signin-pages">${pages.map((cv, i) => `<img src="${cv.toDataURL("image/jpeg", 0.9)}" alt="簽到表第 ${i + 1} 頁">`).join("")}</div>
    <div class="modal-actions"><span class="spacer"></span>
      <button class="btn-sm" data-close type="button">關閉</button>
      <button class="btn-sm dark" data-dl type="button">⬇ 下載 PDF</button></div></div>`;
  document.body.appendChild(wrap);
  wrap.addEventListener("click", e => {
    if (e.target === wrap || e.target.closest("[data-close]")) wrap.remove();
    if (e.target.closest("[data-dl]")) { saveBlob(pagesToPDF(pages), `${name}.pdf`); toast("簽到表 PDF 已下載"); }
  });
}
async function signinPages(sheets) {
  const W = 595.28, H = 841.89, M = 48, GAP = 16, HEAD = 26, SCALE = 200 / 72;   // 單位 pt；200 dpi
  let ROW = 36;
  const FONT = '"Noto Sans TC", "PingFang TC", "Microsoft JhengHei", "Heiti TC", sans-serif';
  try { await document.fonts.load(`16px "Noto Sans TC"`); } catch (e) {}
  const pages = [];
  const newPage = title => {
    const cv = document.createElement("canvas"); cv.width = Math.round(W * SCALE); cv.height = Math.round(H * SCALE);
    const g = cv.getContext("2d"); g.scale(SCALE, SCALE);
    g.fillStyle = "#fff"; g.fillRect(0, 0, W, H);
    g.fillStyle = "#1a5fd0"; g.font = `bold 17px ${FONT}`; g.textAlign = "center"; g.textBaseline = "middle";
    fitText(g, title, W / 2, M + 4, W - M * 2, 17, 11, "bold");
    pages.push(cv); return { g, y: M + 34 };
  };
  // 名字太長：先縮小字，還放不下就分兩行
  function fitText(g, text, x, y, maxW, size, min, weight = "") {
    let s = size;
    for (; s > min; s -= 0.5) { g.font = `${weight} ${s}px ${FONT}`; if (g.measureText(text).width <= maxW) break; }
    if (g.measureText(text).width <= maxW) { g.fillText(text, x, y); return; }
    const words = text.includes(" ") ? text.split(" ") : [...text];
    let line1 = "";
    for (const w of words) { const t = line1 ? line1 + (text.includes(" ") ? " " : "") + w : w; if (g.measureText(t).width > maxW && line1) break; line1 = t; }
    const line2 = text.slice(line1.length).trim();
    g.fillText(line1, x, y - s * 0.6); g.fillText(line2, x, y + s * 0.6);
  }
  const colW = (W - M * 2) / 2, nameW = colW * 0.36;
  const drawGroup = (g, grp, x, y, rows) => {
    g.strokeStyle = "#000"; g.lineWidth = 0.8; g.fillStyle = "#000"; g.textAlign = "center"; g.textBaseline = "middle";
    g.strokeRect(x, y, colW, HEAD + rows * ROW);
    g.font = `bold 12px ${FONT}`; g.fillText(grp.label, x + colW / 2, y + HEAD / 2);
    for (let i = 0; i < rows; i++) {
      const ry = y + HEAD + i * ROW;
      g.beginPath(); g.moveTo(x, ry); g.lineTo(x + colW, ry); g.moveTo(x + nameW, ry); g.lineTo(x + nameW, ry + ROW); g.stroke();
      if (grp.names[i]) fitText(g, grp.names[i], x + nameW / 2, ry + ROW / 2, nameW - 8, 13, 10.5);
    }
  };
  for (const sh of sheets) {
    // 一個場次盡量放在同一頁：格子高度 36pt，放不下就縮小（最小 26pt），再放不下才換頁
    const pairs = [];
    for (let i = 0; i < sh.groups.length; i += 2) pairs.push(Math.max(...sh.groups.slice(i, i + 2).map(x => x.names.length)));
    const avail = H - M - (M + 34), totalRows = pairs.reduce((a, b) => a + b, 0);
    const fit = (avail - pairs.length * (HEAD + GAP) + GAP) / totalRows;
    ROW = fit >= 26 ? Math.min(36, fit) : 32;   // 一頁放不下就不硬擠，用好簽名的高度分頁
    let p = newPage(sh.title), first = true;
    for (let i = 0; i < sh.groups.length; i += 2) {
      const pair = sh.groups.slice(i, i + 2), rows = Math.max(...pair.map(x => x.names.length));
      const h = HEAD + rows * ROW;
      if (!first && p.y + h > H - M) p = newPage(`${sh.title}（續）`);
      pair.forEach((grp, k) => drawGroup(p.g, grp, M + k * colW, p.y, rows));
      p.y += h + GAP; first = false;
    }
  }
  return pages;
}
// 把每一頁的 canvas（JPEG）包成 PDF
function pagesToPDF(pages) {
  const W = 595.28, H = 841.89;
  const enc = new TextEncoder(), chunks = [], offsets = [];
  let len = 0;
  const push = d => { const b = typeof d === "string" ? enc.encode(d) : d; chunks.push(b); len += b.length; };
  const obj = (n, body) => { offsets[n] = len; push(`${n} 0 obj\n`); body(); push("\nendobj\n"); };
  push("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  const n = pages.length, kids = pages.map((_, i) => `${3 + i * 3} 0 R`).join(" ");
  obj(1, () => push("<< /Type /Catalog /Pages 2 0 R >>"));
  obj(2, () => push(`<< /Type /Pages /Count ${n} /Kids [${kids}] >>`));
  for (let i = 0; i < n; i++) {
    const cv = pages[i], jpg = Uint8Array.from(atob(cv.toDataURL("image/jpeg", 0.9).split(",")[1]), ch => ch.charCodeAt(0));
    const pg = 3 + i * 3, content = `q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`;
    obj(pg, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 ${pg + 2} 0 R >> >> /Contents ${pg + 1} 0 R >>`));
    obj(pg + 1, () => push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`));
    obj(pg + 2, () => { push(`<< /Type /XObject /Subtype /Image /Width ${cv.width} /Height ${cv.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`); push(jpg); push("\nendstream"); });
  }
  const total = 3 + n * 3, xref = len;
  push(`xref\n0 ${total}\n0000000000 65535 f \n` + offsets.slice(1, total).map(o => String(o).padStart(10, "0") + " 00000 n \n").join(""));
  push(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(chunks, { type: "application/pdf" });
}
const inDays = n => { const d = new Date(today() + "T00:00:00"); d.setDate(d.getDate() + n); return localIso(d).slice(0, 10); };
const rosterState = { session: "all", pendingOnly: false };

// 僅複製活動設定。日期以首場為基準平移，建立時由表單產生新的場次編號。
function copyEvent(source) {
  const sessions = [...source.sessions].sort((a,b)=>a.date.localeCompare(b.date));
  const base = sessions[0]?.date;
  const value = {
    roundId:currentRound()?.id || "", title:source.title+"（副本）", desc:source.desc,
    fee:source.fee, memberPays:source.memberPays, singlePays:source.singlePays, generalPays:source.generalPays,
    media:structuredClone(source.media || []),
    sessions:sessions.map(({time,place,capacity})=>({date:"",time,place,capacity}))
  };
  const editor = openEditor({title:"複製活動", fields:CLASS_FIELDS, value, saveLabel:"建立新活動", onSave:out=>{
    if (out.sessions.some(s=>s.date<today())) { toast("新活動的日期不可早於今天"); return false; }
    const id = "c"+crypto.randomUUID();
    Store.insert("classes", {id, type:source.type, mode:"first",
      membersOnly:!!source.membersOnly, art:source.art, tone:source.tone, ...out});
    if (!storageOk()) return false;
    go(`event-detail.html?id=${encodeURIComponent(id)}`);
  }});
  const first = editor.querySelector("[data-date]");
  first.closest("fieldset").parentElement.before(Object.assign(document.createElement("p"), {className:"form-hint copy-hint",
    textContent:"選擇首場日期後會帶入其他場次與報名時間，可再調整。不複製報名、候補或分組名單。"}));
  if (!base) return;
  const dates = [...editor.querySelectorAll("[data-date]")];
  const shifted = new Map();
  first.addEventListener("change", () => {
    if (!first.value) return;
    const delta = Date.parse(first.value) - Date.parse(base);
    const fill = (el,old) => {
      if (!el || !old || !Number.isFinite(delta) || (el.value && el.value!==shifted.get(el))) return;
      const day = Date.parse(old.slice(0,10));
      if (!Number.isFinite(day)) return;
      el.value = new Date(day+delta).toISOString().slice(0,10) + (el.type==="date" ? "" : old.slice(10,16)||"T00:00");
      shifted.set(el,el.value);
    };
    dates.slice(1).forEach((el,i)=>fill(el,sessions[i+1].date));
    for (const k of ["memberOpen","singleOpen","publicOpen"]) fill(editor.querySelector(`[name="${k}"]`),source[k]);
  });
}

function renderClassStaff() {
  const box = $("#staff-class");
  if (!box) return;
  const c = findClass(getParam("id"));
  const rerender = () => PAGES["event-detail"]();
  const addCopy = () => {
    const button = document.createElement("button");
    button.type = "button"; button.className = "btn-sm"; button.textContent = "複製活動";
    button.dataset.copyEvent = "";
    button.onclick = () => copyEvent(c);
    box.querySelector("[data-edit]").after(button);
  };
  if (rosterState.session !== "all" && !c.sessions.some(s => s.id === rosterState.session)) rosterState.session = "all";
  const sessOpts = c.sessions.map(s => [s.id, sessLabel(s)]);
  const sessCols = [
    { key: "date", label: "日期", type: "date" }, { key: "time", label: "時間", width: "8em" }, { key: "place", label: "地點", width: "7em" },
    { key: "capacity", label: "名額", type: "number", width: "5em" },
    { key: "taken", label: "已佔名額", type: "view", text: r => taken(r) }, { key: "left", label: "剩餘", type: "view", text: r => remaining(r) },
  ];
  const all = Store.all("registrations").filter(r => r.classId === c.id);
  const pendingCount = all.filter(r => r.status === "reviewing").length;
  const rows = all.filter(r => (rosterState.session === "all" || r.sessionId === rosterState.session) && (!rosterState.pendingOnly || r.status === "reviewing"))
    .sort((a, b) => a.sessionId.localeCompare(b.sessionId) || String(a.group).localeCompare(String(b.group), undefined, { numeric: true }) || a.name.localeCompare(b.name));
  // 一般報名與候補遞補的身分、費用均以報名紀錄為準。內定者也可能有會員帳號。
  const isReserved = r => r.kind === "reserved" && !r.requestId;
  const readOnly = r => !isReserved(r) || !!r.userId;
  const bySid = new Map(Store.all("users").filter(u=>u.sid).map(u=>[u.sid.trim().toUpperCase(), u]));
  const accountFields = u => ({ userId:u.id, name:u.name, sid:u.sid, dept:u.dept || "", email:u.email || "" });
  const personal = (key, label, width) => ({ key, label, width, readOnly, text: r => r[key] || "" });
  const cols = [
    personal("name", "姓名", "6em"),
    { key: "sessionId", label: "場次", type: "select", options: sessOpts, text: r => optLabel(sessOpts, r.sessionId) },
    personal("sid", "學號", "8em"), personal("dept", "系級", "6em"), personal("email", "Email", "16em"),
    { key: "kind", label: "身分", type: "select", options: KIND_OPTS, readOnly, text: r => optLabel(KIND_OPTS, r.kind) },
    { key: "friends", label: "共同參與人", width: "9em" }, { key: "last5", label: "末五碼", width: "4.5em" },
    { key: "transferAt", label: "匯款時間", type: "view", text: r => fmtTransfer(r.transferAt) },
    { key: "fee", label: "金額", readOnly: r => !isReserved(r),
      html: r => `<input type="number" min="0" max="2147483647" step="1" data-k="fee" aria-label="金額" style="width:7em" value="${esc(r.fee ?? 0)}">`,
      text: r => r.fee ? `NT$${r.fee}` : "免費" },
    { key: "status", label: "狀態", type: "select", options: STATUS_OPTS,
      html: r => {
        const options = STATUS_OPTS.filter(([value]) => value === r.status || !r.fee || ["cancelled","held"].includes(value));
        return `<select data-k="status" aria-label="報名狀態">${options.map(([value,label]) => `<option value="${value}" ${value === r.status ? "selected" : ""}>${label}</option>`).join("")}</select>
          ${r.status === "reviewing" && r.fee > 0 ? '<button type="button" class="btn-sm caramel" data-reconcile>確認收款</button>' : ""}`;
      },
      text: r => optLabel(STATUS_OPTS, r.status) + (r.status === "held" ? `（${holdUntil(r)} 前）` : r.cancelReason === "expired" ? "（逾期自動取消）" : "") },
    { key: "group", label: "組別", width: "3em" },
  ];
  const live = all.filter(r => r.status !== "cancelled" && (rosterState.session === "all" || r.sessionId === rosterState.session));
  const n = k => live.filter(r => r.kind === k).length;
  const cap = c.sessions.filter(s => rosterState.session === "all" || s.id === rosterState.session).reduce((a, s) => a + (s.capacity || 0), 0);
  const pending = live.filter(r => r.status === "reviewing");
  const held = live.filter(r => r.status === "held");

  box.innerHTML = `<div class="staff-panel">
    <div class="staff-panel-head"><span class="staff-tag">✎ 幹部編輯</span><h3>${esc(c.title)}・${c.type === "class" ? "社課" : "活動"}管理</h3><span class="spacer"></span>
      <button class="btn-sm caramel" data-pending-jump type="button">待對帳 ${pendingCount} 筆 ↓</button>
      <button class="btn-sm" data-edit type="button">✎ 編輯${c.type === "class" ? "社課" : "活動"}資訊</button></div>

    ${articleHTML(c.desc)}
    ${hasPayingTier(c) && !bankReady() ? bankNotice(true) : ""}
    <p class="form-hint" style="margin-top:8px">各身分開放：${tiersFor(c).map((t, i) => `${t.label} ${fmtDate(openDate(c, i))}`).join("　→　")}　｜　名額最多保留 ${HOLD_HOURS} 小時，付費報名最晚於場次開始前 3 小時截止</p>

    <h4 class="staff-h">場次與名額</h4>
    ${editableTable("sessions", sessCols, c.sessions, { empty: "還沒有場次" })}
    <button class="btn-sm" data-add-session type="button" style="margin-top:10px">＋ 新增場次</button>

    <h4 class="staff-h" id="roster">參與名單</h4>
    <div class="admin-toolbar">
      <select data-f="session"><option value="all">全部場次</option>${sessOpts.map(([v, l]) => `<option value="${v}" ${rosterState.session === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>
      <label class="check-line"><input type="checkbox" data-f="pending" ${rosterState.pendingOnly ? "checked" : ""}> 只看待對帳</label>
      <span class="spacer"></span>${exportButtons("roster")}
    </div>
    <div class="stat-row"><div><b>${live.length}<small>/${cap}</small></b>已佔名額／總名額</div><div><b>${live.filter(r => r.status === "confirmed").length}</b>報名成功</div>${KIND_OPTS.map(([k, l]) => `<div><b>${n(k)}</b>${l}</div>`).join("")}<div><b>${held.length}</b>待完成</div><div><b>${pending.length}</b>待對帳</div></div>
    <p class="form-hint" style="margin:6px 0 10px">對帳：請核對銀行入帳金額、匯款時間及末五碼，再按「確認收款」。確認後才會完成報名並排入寄信佇列。「保留名額・待完成」最長保留 ${HOLD_HOURS} 小時，付費以場次開始前 3 小時為限，免費以場次結束為限，逾期自動釋出名額，不用手動處理。</p>
    ${rosterState.pendingOnly ? `<div id="pending-list" tabindex="-1">${pending.map(r => `
      <div class="payment-summary">
        <strong>${esc(r.name)} · NT$${Number(r.fee)}</strong>
        <div>${esc(optLabel(sessOpts,r.sessionId))}</div>
        <div>末五碼 <b>${esc(r.last5)}</b> · ${fmtTransfer(r.transferAt)}</div>
        ${r.fee > 0 ? `<button class="btn-sm caramel" type="button" data-payment-id="${esc(r.id)}">確認收款</button>` : ""}
      </div>`).join("") || "目前沒有待對帳款項"}</div>` : ""}
    ${rows.length ? '<p class="form-hint">要永久刪除報名紀錄，請先將狀態改為「已取消」。</p>' : ""}
    ${editableTable("registrations", cols, rows, {
      canDelete: r => r.status === "cancelled",
      deleteHint: "請先將報名狀態改為「已取消」",
      empty: rosterState.pendingOnly ? "沒有待對帳 🎉" : "還沒有人報名", rowClass: r => r.status === "cancelled" ? "muted" : r.status === "reviewing" ? "review" : r.status === "held" ? "held" : "" })}

    ${waitlistPanel(c)}

    <div class="two-col" style="margin-top:18px">
      <form id="add-reserved" class="sub-panel">
        <h4>新增內定人選</h4>
        <div class="field-grid">
          <div><label for="reserved-sid">學號</label><input id="reserved-sid" name="sid" autocomplete="off"></div>
          <div><label for="reserved-name">姓名</label><input id="reserved-name" name="name" required></div>
          <div><label for="reserved-email">Email</label><input type="email" id="reserved-email" name="email"></div>
          <div><label for="reserved-dept">系級</label><input id="reserved-dept" name="dept"></div>
          <div><label for="reserved-sessionId">場次</label><select id="reserved-sessionId" name="sessionId">${sessOpts.map(([v, l]) => `<option value="${v}" ${rosterState.session === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></div>
        </div>
        <button class="btn-sm dark" type="submit" style="margin-top:10px">＋ 加入名單</button>
      </form>
      <div class="sub-panel">
        <h4>自動分組</h4>
        <p class="form-hint">${siteCopy("signup","grouped")}</p>
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:end;margin-top:8px"><div><label for="group-size">每組人數上限</label><input type="number" id="group-size" min="2" max="20" value="4" style="width:6em"></div>
          <button class="btn-sm caramel" data-group type="button">產生分組</button>
          <button class="btn-sm" data-signin type="button">🖨 簽到表</button></div>
        <p class="form-hint" style="margin-top:6px">分好組後按「簽到表」，先在畫面上顯示 A4 簽到表，確認後再下載 PDF（每個場次一頁，上面的場次篩選選「全部」就一次產生所有場次）。</p>
        <div id="group-notes"></div>
      </div>
    </div>
  </div>`;

  addCopy();
  const checkSeat = (sessionId, sid, id) => {
    const session = c.sessions.find(x => x.id === sessionId);
    const others = activeRegs().filter(x => x.classId === c.id && x.id !== id);
    const original = id && Store.get("registrations",id);
    if (session && !sessionOpen(session) && (!original || original.sessionId !== sessionId || original.status === "cancelled")) return "場次已結束";
    if (!session || others.filter(x => x.sessionId === sessionId).length >= session.capacity) return "場次已滿，請更換場次";
    if (sid && others.some(x => (x.sid || "").toUpperCase() === sid)) return "這個學號已報名本活動";
  };
  gridTools(box,"sessions",sessCols,c.sessions,null);
  gridTools(box,"registrations",cols,rows,"報名名單_"+c.title,{
    eligible:r=>r.status==="reviewing" && r.fee>0,
    amount:r=>Number(r.fee), confirm:r=>Api.confirmPayment(r), render:rerender,
    note:"請逐筆核對銀行入帳。確認後將完成報名並排入成功通知。"
  });
  bindTables(box, {
    onEdit: (t, id, k, v) => {
      if (t === "registrations") {
        const record = Store.get(t,id);
        if (k === "fee" && !isReserved(record)) return "一般報名金額為唯讀";
        if (["name","sid","dept","email","kind"].includes(k) && readOnly(record)) return "報名身分與帳號資料為唯讀";
      }
      if (t === "registrations" && ["sessionId","status","sid"].includes(k)) {
        const row = { ...Store.get(t, id), [k]: v };
        if (row.status !== "cancelled") {
          if (k === "status" && v === "held" && !openSessions(c).some(s=>s.id===row.sessionId)) return "場次已結束";
          if (row.status === "held" && paymentClosed(c.sessions.find(s=>s.id===row.sessionId),row.fee)) return REG_MSG.payment_closed;
          const problem = checkSeat(row.sessionId, (row.sid || "").toUpperCase(), id);
          if (problem) return problem;
        }
      }
      if (t === "registrations" && k === "sid" && bySid.has(v)) {
        Store.update(t,id,accountFields(bySid.get(v)));
        return false;
      }
      if (t === "sessions" && k === "capacity" && (!Number.isInteger(v) || v < activeRegs().filter(x => x.sessionId === id).length)) {
        rerender(); return "名額不能少於已佔名額";
      }
      // 幹部手動改回「保留名額」：重新給 24 小時；改成其他狀態就不再算逾期取消
      if (t === "registrations" && k === "status") { Store.update("registrations", id, { status: v, cancelReason: "", ...(v === "held" ? { createdAt: new Date().toISOString() } : {}) }); return false; }
      if (t !== "sessions") return true;
      const s = c.sessions.find(x => x.id === id); s[k] = v; Store.save(); return false;
    },
    onDelete: (t, id) => {
      const record = t === "registrations" && Store.get(t,id);
      if (t === "registrations" && record?.status !== "cancelled") return "請先將報名狀態改為「已取消」";
      if (t !== "sessions") return true;
      if (["registrations","waitlist"].some(t=>Store.all(t).some(r=>r.sessionId===id))) return "這個場次已有報名或候補紀錄，請保留場次";
      if (c.sessions.length <= 1) return "至少要留一個場次；要改時間請直接修改這個場次";
      c.sessions = c.sessions.filter(s => s.id !== id); Store.save(); return false;
    },
    after: k => { if (["delete", "capacity", "date", "time", "status", "sessionId", "kind", "fee", "sid"].includes(k)) rerender(); },
  });
  box.querySelector("[data-edit]").addEventListener("click", () => openEditor({
    title: "編輯社課資訊", fields: CLASS_FIELDS, value: c,
    onSave: v => { Object.assign(c, v); Store.save(); if (!storageOk()) return false; rerender(); },
    onDelete: () => {
      if (all.some(r => r.status !== "cancelled")) { toast("已經有人報名，請先取消所有報名再刪除"); return; }
      if (all.length || Store.all("waitlist").some(x => x.classId === c.id)) return toast("已有報名或候補紀錄，無法刪除");
      Store.remove("classes",c.id); go("event.html");
    },
  }));
  box.querySelector("[data-pending-jump]").onclick = async () => {
    rosterState.session = "all";
    rosterState.pendingOnly = true;
    await rerender();
    const list = $("#pending-list");
    list?.focus({preventScroll:true});
    list?.scrollIntoView({block:"start"});
  };
  box.querySelectorAll("[data-reconcile],[data-payment-id]").forEach(button => button.addEventListener("click", async () => {
    const r = Store.get("registrations", button.dataset.paymentId || button.closest("tr").dataset.id);
    if (!r || r.status !== "reviewing" || !(r.fee > 0)) return;
    if (!await confirmAction("核對匯款", "確認收款", `確認已收到 ${r.name} 的 NT$${r.fee}？\n${optLabel(sessOpts,r.sessionId)}\n末五碼 ${r.last5}　匯款時間 ${fmtTransfer(r.transferAt)}\n確認後將完成報名並寄送成功通知。`)) return;
    button.disabled = true;
    try {
      const ok = await Api.confirmPayment(r);
      rerender();
      toast(ok ? "已確認收款，報名成功" : "資料有變動，請重新核對");
    } catch {
      button.disabled = false;
      toast("無法確認對帳結果，請重新整理後核對");
    }
  }));
  box.querySelector("[data-add-session]").addEventListener("click", () => {
    box.querySelector("[data-edit]").click();
    if (c.sessions.length) document.querySelector(".modal [data-more-slot]").click();
  });
  box.addEventListener("change", e => {
    if (e.target.dataset.f === "session") { rosterState.session = e.target.value; rerender(); }
    if (e.target.dataset.f === "pending") { rosterState.pendingOnly = e.target.checked; rerender(); }
  });
  box.addEventListener("click", e => {
    const fname = () => `參與名單_${c.title}${rosterState.session !== "all" ? "_" + fmtDate(c.sessions.find(s => s.id === rosterState.session).date, false).replace("/", "-") : ""}`;
    const exp = rows.filter(r => r.status !== "cancelled");
    if (e.target.closest("[data-copy]")) copySheet(cols, exp);
    if (e.target.closest("[data-export]")) downloadSheet(fname(), cols, exp);
    if (e.target.closest("[data-signin]")) {
      const sess = c.sessions.filter(s => rosterState.session === "all" || s.id === rosterState.session);
      const sheets = sess.map(s => ({ title: `${fmtDate(s.date)} ${s.time || ""} ${c.title}`.replace(/\s+/g, " "), groups: groupsOf(activeRegs().filter(r => r.classId === c.id && r.sessionId === s.id && r.status === "confirmed")) }))
        .filter(x => x.groups.length);
      if (!sheets.some(x => x.groups.some(g => g.label !== "未分組"))) { toast("還沒有分組，請先按「產生分組」"); return; }
      const name = `簽到表_${c.title}${sess.length === 1 ? "_" + fmtDate(sess[0].date, false).replace("/", "-") : ""}`;
      signinPages(sheets).then(pages => showSignin(pages, name)).catch(() => toast("產生失敗，請再試一次"));
    }
    if (e.target.closest("[data-group]")) {
      const size = +box.querySelector("#group-size").value || 4, notes = [];
      c.sessions.filter(s => rosterState.session === "all" || s.id === rosterState.session).forEach(s => {
        const regs = activeRegs().filter(r => r.classId === c.id && r.sessionId === s.id && r.status === "confirmed");
        const res = Grouping.makeGroups(regs.map(r => ({ id: r.sid || r.id, name: r.name, friends: r.friends, _id: r.id })), { groupSize: size });
        res.groups.forEach((g, i) => g.forEach(p => Store.update("registrations", p._id, { group: String(i + 1) })));
        res.notes.forEach(x => notes.push(`${sessLabel(s)}：${x}`));
      });
      toast("分組完成");
      rerender();
      if (notes.length) $("#group-notes").innerHTML = `<ul class="note-list">${notes.map(x => `<li>${esc(x)}</li>`).join("")}</ul>`;
    }
  });
  box.querySelectorAll("[data-promote]").forEach(b => b.addEventListener("click", async () => {
    const w = Store.get("waitlist", b.dataset.promote);
    const u = w && Store.get("users", w.userId);
    if (!u || w.status !== "waiting") return toast("候補名單已變更，請重新整理");
    if (paymentClosed(c.sessions.find(s=>s.id===w.sessionId),feeFor(c,effectiveRole(u)))) return toast(REG_MSG.payment_closed);
    if (feeFor(c, effectiveRole(u)) > 0 && !bankReady()) return toast("請先完成收款設定");
    const panel = b.closest(".sub-panel");
    if (!await confirmAction("候補遞補", "確認遞補", `確定遞補 ${u.name}（${u.sid}）至 ${panel.querySelector("b").textContent}？\n系統將自動寄送通知信。名額最多保留 ${HOLD_HOURS} 小時，付費以場次開始前 3 小時為限，免費以場次結束為限。`)) return;
    panel.querySelectorAll("[data-promote]").forEach(btn => btn.disabled = true);
    try {
      const r = await Api.staffPromote(w.sessionId, w.id);
      const errors = { payment_closed: REG_MSG.payment_closed, session_over: "這個場次已結束，不能遞補", full: "這個場次已額滿", not_waiting: "此人已不在候補名單", already_registered: "此人已有報名紀錄", forbidden: "沒有遞補權限" };
      await refreshSeats(c);
      rerender();
      toast(r.ok ? `已遞補 ${r.name}，系統將自動寄送通知信` : errors[r.code] || "無法確認遞補結果，請重新整理查看名單");
    } catch {
      toast("無法確認遞補結果，請重新整理查看名單");
    }
  }));
  const reserveForm = box.querySelector("#add-reserved");
  const fields = reserveForm.elements;
  let manual = null;
  function matchAccount() {
    const sid = fields.sid.value.normalize("NFKC").trim().toUpperCase();
    const account = bySid.get(sid);
    const keys = ["name","dept","email"];
    if (account && !manual) manual = Object.fromEntries(keys.map(key=>[key,fields[key].value]));
    for (const key of keys) {
      fields[key].readOnly = !!account;
      if (account || manual) fields[key].value = (account || manual)[key] || "";
    }
    if (!account) manual = null;
    return account;
  }
  fields.sid.addEventListener("input",matchAccount);
  reserveForm.addEventListener("submit", async e => {
    e.preventDefault();
    const account = matchAccount();
    const f = e.target, btn = f.querySelector("button"), name = fields.name.value.trim();
    const sid = f.sid.value.normalize("NFKC").trim().toUpperCase();
    if (btn.disabled) return;
    if (!name) return toast("請填寫姓名");
    if (sid && !/^[A-Z]\d{9}$/.test(sid)) return toast("學號應為一個英文字母加九位數字");
    const problem = checkSeat(f.sessionId.value, sid);
    if (problem) return toast(problem);
    if (activeRegs().some(x => x.classId === c.id && (x.name || "").trim() === name)
        && !await confirmAction("發現同名報名者", "仍要加入", "本活動已有同名報名者，請核對學號。確定是不同人並加入名單？")) return;
    const person = account ? accountFields(account) : {userId:null, name, sid, dept:fields.dept.value.trim(), email:fields.email.value.trim()};
    btn.disabled = true;
    Store.insert("registrations", { classId: c.id, sessionId: f.sessionId.value, ...person,
      kind: "reserved", fee: 0, friends: "", last5: "", status: "confirmed", group: "" });
    if (!await Store.flush()) { btn.disabled = false; return; }
    toast("已加入 " + name); rerender();
  });
}

function waitlistPanel(c) {
  const rows = Store.all("waitlist").filter(w => w.userId && w.classId === c.id && w.status === "waiting");
  if (!rows.length) return `<h4 class="staff-h">候補名單</h4><p class="form-hint">目前沒有人候補。額滿後報名的人可以加入候補，名額釋出後在這裡手動遞補。</p>`;
  return `<h4 class="staff-h">候補名單（${rows.length}）</h4>
    <p class="form-hint" style="margin-bottom:8px">有候補者時，釋出的名額不開放直接報名。請選擇要遞補的成員。確認後系統會自動寄信，名額最多保留 ${HOLD_HOURS} 小時，付費以場次開始前 3 小時為限，免費以場次結束為限。</p>
    <div class="wait-grid">${c.sessions.map(s => {
      const q = rows.filter(w => w.sessionId === s.id).map(w => ({ w, u: Store.get("users", w.userId) })).filter(x => x.u)
        .sort((a, b) => a.w.createdAt.localeCompare(b.w.createdAt));
      const disabled = !sessionOpen(s) ? "場次已結束" : remaining(s) <= 0 ? "沒有空位" : "";
      return `<div class="sub-panel"><b>${sessionSummary(s)}</b>　剩 ${remaining(s)} 位・候補 ${q.length} 人
        <ul class="wait-list">${q.map(({ w, u }) => `<li><span>${esc(u.name)} <span class="badge role-${ROLE[u.role].cls}">${ROLE[u.role].label}</span><br><small>${esc(u.sid)}</small></span>
          <button class="btn-sm dark" type="button" data-promote="${esc(w.id)}" aria-label="遞補 ${esc(u.name)} ${esc(u.sid)}" ${disabled ? `disabled title="${disabled}"` : ""}>遞補</button></li>`).join("") || "<li class='form-hint'>沒有人</li>"}</ul></div>`;
    }).join("")}</div>`;
}
