/* ---------- 幹部區 ---------- */
const ROUND_FIELDS = [
  { key: "semester", label: "學期", required: true },
  { key: "openAt", label: "開放申請", type: "datetime-local", required: true, hint: "開放後到最終名單定案前，幹部以外的人身分都暫時是非社員" },
  { key: "closeAt", label: "申請截止", type: "datetime-local", required: true },
  { key: "publishAt", label: "預計公布結果", type: "datetime-local" },
  { key: "semesterFee", label: "學期社費", type: "number" },
  { key: "feeDue", label: "社費繳費期限", type: "datetime-local", required:true, hint:"台灣時間。逾期未送出繳費資料將取消申請，依順位自動遞補。" },
  { key: "intro", label: "申請頁說明", type: "textarea", rows: 4 },
  { key: "questions", label: "表單問題工具", type: "questions" },
];
// 學號：1 個英文字母＋9 位數字（例：B124020000），從貼上的每一行裡找出來

const upper = v => String(v || "").toUpperCase();
const userBySid = sid => Store.all("users").find(u => upper(u.sid) === upper(sid));
// 本輪名單對應到的帳號：chosen 中選、waiting 有順位且仍在等候者
function roundLists(r) {
  const rows = Store.all("decisions").filter(d => d.roundId === r.id).map(d => ({ d, u: userBySid(d.sid) })).filter(x => x.u && x.u.role !== "staff");
  const order = { reviewing: 0, unpaid: 1, paid: 2 };
  return {
    chosen: rows.filter(x => x.d.decision === "member").map(x => ({ ...x.u, payBy:x.d.payBy || r.feeDue, promoted: x.d.promoted, offerRequested: x.d.offerRequested })).sort((a, b) => order[a.feeStatus || "unpaid"] - order[b.feeStatus || "unpaid"]),
    expired: rows.filter(x=>x.d.expired).length,
    singles: rows.filter(x=>x.d.decision==="single" && !x.d.expired).length,
    waiting: rows.filter(x=>x.d.decision==="single" && x.d.rank && !x.d.expired)
      .map(x=>({...x.u,rank:x.d.rank})).sort((a,b)=>a.rank-b.rank),
  };
}
const isOverdue = (r, u) => !!(u.payBy || r.feeDue) && NOW() >= endOfDay(u.payBy || r.feeDue) && (u.feeStatus || "unpaid") === "unpaid";
const FINAL_COLS = ["name", "sid", "dept", "email"].map((key, i) => ({ key, label: ["姓名", "學號", "系級", "Email"][i], type: "view" }));
const WAIT_COLS = [
  { key: "name", label: "姓名", type: "view" }, { key: "sid", label: "學號", type: "view" }, { key: "dept", label: "系級", type: "view" },
  { key: "_state", label: "狀態", type: "view", text: u => "候補第 "+u.rank+" 位" },
];

const feeGroup = (r, u) => isOverdue(r, u) ? "overdue" : u.feeStatus || "unpaid";
const roundTime = t => t ? new Date(t).toLocaleString("zh-TW", {
  timeZone: "Asia/Taipei", year: "numeric", month: "numeric", day: "numeric",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
}) : "未設定";

function roundIcon(name) {
  const path = {
    eye: "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12ZM15 12a3 3 0 1 0-6 0 3 3 0 1 0 6 0",
    edit: "M4 20l4-1L21 6l-3-3L5 16l-1 4ZM15 6l3 3M13 20h8",
    export: "M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5",
    import: "M12 15V3m-5 5 5-5 5 5M4 15v5h16v-5",
    copy: "M8 8h12v13H8zM4 16V3h12",
    calendar: "M3 5h18v16H3zM7 3v5m10-5v5M3 11h18",
    clock: "M21 12a9 9 0 1 0-18 0 9 9 0 1 0 18 0M12 7v5l3 2",
    fee: "M3 5h18v14H3zM3 10h18M7 15h3",
    arrow: "m9 6 6 6-6 6",
  }[name];
  return `<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;
}

function listActions(key, title = "匯出 Excel") {
  return `<button type="button" class="btn-sm" data-copy="${key}">${roundIcon("copy")}複製</button>
    <button type="button" class="btn-sm" data-export="${key}">${roundIcon("export")}${title}</button>`;
}

function reconcileHTML(r, lists) {
  const {chosen, waiting} = lists;
  const groups = {all:"全部", reviewing:"待對帳", unpaid:"待繳費", overdue:"已逾期", paid:"已繳清"};
  const counts = {all:chosen.length, reviewing:0, unpaid:0, overdue:0, paid:0};
  chosen.forEach(u => counts[feeGroup(r,u)]++);
  const left = chosen.length - counts.paid;
  const chosenCols = [...feeCols(),
    { key: "_offer", label: "遞補通知", html: u => !u.promoted ? "—" : u.offerRequested ? "已排入寄送" : "未排入，請核對資料" },
    { key:"payBy", label:"個人繳費期限", type:"view", text:u=>fmtDate(u.payBy) || "—" }];
  const waitCols = WAIT_COLS;
  return `<div data-roster="fees">
      <div class="round-tools">
        <div class="fee-filters" role="group" aria-label="篩選社費狀態">
          ${Object.entries(groups).map(([k,label])=>`<button type="button" data-fee-filter="${k}" aria-pressed="${k==="all"}">${label} <b>${counts[k]}</b></button>`).join("")}
        </div>
        <span class="spacer"></span>${chosen.length ? listActions("fees") : ""}
      </div>
      ${editableTable("users", chosenCols, chosen, { noDelete:true, empty:"目前沒有中選者。", rowClass:u=>feeGroup(r,u) })}
      <p hidden data-no-fees class="empty">沒有符合條件的款項。</p>
    </div>
    <div data-roster="waiting" hidden>
      <div class="round-tools"><p class="form-hint">有名額時依順位自動遞補並寄信，繳費期限為遞補後 48 小時。</p><span class="spacer"></span>${waiting.length ? listActions("waiting") : ""}</div>
      ${editableTable("waiting", waitCols, waiting, { noDelete:true, empty:"目前沒有候補者。" })}
    </div>
    <div class="round-finalize">
      <div><b>已繳清 ${counts.paid} / ${chosen.length} 人</b>
        <p class="form-hint">${!chosen.length && !lists.expired ? "尚無中選者，無法定案。" : left ? `還有 ${left} 人未繳清，請核對已送出的款項。` : `定案後，${lists.singles} 人成為單堂社員，逾期的 ${lists.expired} 人為非社員。`}</p>
      </div>
      <button class="btn-sm dark" data-finalize type="button" ${left || (!chosen.length && !lists.expired) ? "disabled" : ""}>確認名單並定案</button>
    </div>`;
}

function roundOverview(r, stage) {
  const steps = ["申請設定", "開放申請", "公布結果", "社費對帳", "名單定案"];
  const fields = [
    ["calendar","開放申請",fmtDate(r.openAt,false)], ["clock","申請截止",fmtDate(r.closeAt,false)],
    ["calendar",r.published ? "已公布" : "預計公布",r.published ? roundTime(r.publishedAt) : fmtDate(r.publishAt,false)],
    ["fee","學期社費","NT$ " + Number(r.semesterFee || 0).toLocaleString("zh-TW")],
    ["clock","繳費期限",fmtDate(r.feeDue,false)],
  ];
  return `<div class="round-overview">
    <ol class="round-steps" aria-label="本期進度">${steps.map((label,i)=>`<li ${i===stage ? 'aria-current="step"' : ""} class="${i<stage ? "done" : ""}"><b>${i<stage ? "✓" : i+1}</b>${label}</li>`).join("")}</ol>
    <div class="round-settings">
      <dl>${fields.map(([icon,label,value])=>`<div><dt>${roundIcon(icon)}${label}</dt><dd>${esc(value || "未設定")}</dd></div>`).join("")}</dl>
      <button type="button" class="btn-sm ${stage===0 ? "dark" : ""}" data-edit-round>${roundIcon("edit")}編輯申請設定</button>
    </div>
    ${r.semesterFee && !bankReady() && !r.finalized ? `<p class="round-warning" role="status">收款資料尚未設定，請在${r.published?"遞補":"公布結果"}前完成<a href="content.html#bank">匯款與繳費設定</a>。</p>` : ""}
  </div>`;
}

function setupPreview(r) {
  const questions = applicationQuestions(r);
  const types = {short:"簡答",long:"段落",single:"單選",multi:"複選"};
  return `<h2>申請表問題 <span>${questions.length} 題</span></h2>
    <p class="form-hint">系統會自動帶入姓名、學號、系級和 Email。</p>
    <ol class="round-questions">${questions.map((q,i)=>`<li>
      <span>${String(i+1).padStart(2,"0")}</span>
      <div>${esc(q.label)}${q.options?.length ? `<p class="form-hint">${esc(q.options.join("、"))}</p>` : ""}</div>
      <small>${types[q.type] || "簡答"} · ${q.required ? "必填" : "選填"}</small>
    </li>`).join("")}</ol>
    ${questions.length ? "" : '<p class="empty">尚未新增問題，可在「編輯申請設定」中新增。</p>'}`;
}

function publishPanel(r, total) {
  const eligible = eligibleApplicants(r.id).size;
  return `<div class="round-publish">
    <div class="round-tools">
      <h2>抽選與公布 <span>有效申請 ${eligible} 人</span></h2><span class="spacer"></span>
      ${total ? listActions("apps","匯出申請名單") : ""}
      <button type="button" class="btn-sm dark" data-import-winners>${roundIcon("import")}匯入中選名單</button>
      <input hidden type="file" accept=".xlsx" aria-label="匯入中選名單 Excel" data-winner-file>
    </div>
    <p class="form-hint">匯出後另行抽選，僅匯入中選者的 .xlsx 檔。每列一個學號，多欄時請保留「學號」欄。匯入後請從未中選者中排定候補順位，最多 10 位。未遞補者定案時為單堂社員。</p>
    ${total>eligible ? `<p class="round-warning">${total-eligible} 筆申請無法核對帳號與學號，未列入有效申請。請查看下方名單。</p>` : ""}
    <p role="status" data-import-msg></p>
    <div id="dec-member"></div><fieldset data-ranks hidden><legend>候補順位</legend><p class="form-hint">按順位選擇，未滿 10 人時全數排序。遞補者有 48 小時繳費。</p><div class="rank-grid"></div></fieldset>
    <div class="round-tools round-commit">
      <div><b data-draft-state></b><p class="form-hint" id="decision-count" aria-live="polite"></p></div>
      <span class="spacer"></span>
      <button class="btn-sm" type="button" data-discard-draft hidden>放棄變更</button>
      <button class="btn-sm" data-save-decisions type="button">儲存草稿</button>
      <button class="btn-sm dark" data-publish type="button">公布結果</button>
    </div>
    <p id="publish-msg" role="status"></p>
  </div>`;
}

// 對帳期間身分尚未定案，依目前的中選／候補名單顯示與匯出。
function applicationColumns(r, winners, ranks) {
  const cols = appCols(r);
  const eligible = eligibleApplicants(r.id);
  const decisions = Store.all("decisions").filter(d => d.roundId === r.id);
  const selected = new Set(winners || decisions.filter(d=>d.decision==="member").map(d=>upper(d.sid)));
  const waiting = new Set(decisions.filter(d=>d.decision==="single").map(d=>upper(d.sid)));
  if (r.finalized) {
    const expired = new Set(decisions.filter(d=>d.expired).map(d=>upper(d.sid)));
    const result = cols.at(-1).text;
    cols.at(-1).text = a=>expired.has(upper(a.sid)) ? "繳費逾期・非社員" : result(a);
  }
  if (!r.finalized) cols[cols.length-1] = {key:"_dec", label:"申請狀態", type:"view", text:a=>{
    const sid = upper(a.sid);
    if (!eligible.has(sid)) return "待核對";
    if (selected.has(sid)) return "中選";
    const d = decisions.find(x=>upper(x.sid)===sid);
    if (d?.expired) return "繳費逾期・非社員";
    const rank = ranks ? ranks.indexOf(sid)+1 : d?.rank;
    if (rank) return "候補第 "+rank+" 位";
    if (winners || waiting.has(sid)) return "未中選・定案後單堂社員";
    return "已申請";
  }};
  return cols;
}

function applicationList(r, apps, stage) {
  const cols = applicationColumns(r);
  cols[0] = {...cols[0], html:a=>`<button class="applicant-link" type="button" data-app="${esc(a.id)}" aria-label="查看 ${esc(a.name)} 的申請資料">${esc(a.name || "未填姓名")}${roundIcon("arrow")}</button>`};
  return `<div class="round-apps" data-roster="apps" ${stage>=3 ? "hidden" : ""}>
    ${stage<3 ? `<div class="round-tools"><h2>申請名單 <span>${apps.length} 人</span></h2><span class="spacer"></span>${stage!==2 && apps.length ? listActions("apps") : ""}</div>` :
      `<div class="round-tools"><b>申請資料</b><span class="spacer"></span>${apps.length ? listActions("apps") : ""}</div>`}
    ${editableTable("applications",cols,apps,{noDelete:true,empty:stage<2 ? "尚未收到申請。收到後，名單會顯示在這裡。" : "本期沒有申請紀錄。"})}
  </div>`;
}

function membershipStaffHTML(r) {
  const head = `<div class="round-heading">
    <div><span>MEMBERSHIP</span><h1>社員申請管理</h1></div>
    <button type="button" data-public-view aria-pressed="false">${roundIcon("eye")}查看社員頁</button>
  </div>`;
  if (!r) return head + `<div class="staff-panel" data-management>
    <h2>建立第一期申請</h2><p class="form-hint">設定學期、開放時間、社費和申請表問題。</p>
    <button class="btn-sm dark" data-new-round type="button">＋ 建立第一輪申請</button>
  </div>`;
  const st = roundState(r);
  const stage = r.published ? (r.finalized ? 4 : 3) : st==="open" ? 1 : st==="closed" ? 2 : 0;
  const stateLabel = ["尚未開放","申請中","已截止・待公布","對帳中","已定案"][stage];
  const apps = Store.all("applications").filter(a=>a.roundId===r.id);
  const lists = stage===3 ? roundLists(r) : null;
  const finals = r.finalMembers || [];
  const rosters = lists ? [["fees","中選",lists.chosen.length],["waiting","候補",lists.waiting.length]] : [["final","學期社員",finals.length]];
  rosters.push(["apps","申請名單",apps.length]);
  const tabs = `<div class="roster-switch" role="group" aria-label="切換名單">${rosters.map(([id,label,n],i)=>`<button type="button" data-show-roster="${id}" aria-pressed="${i===0}">${label} <b>${n}</b></button>`).join("")}</div>`;
  const newRound = `<button class="btn-sm ${r.finalized ? "dark" : ""}" data-new-round type="button">＋ 開新一輪申請</button>`;
  return head + `<div class="staff-panel" data-management>
    <div class="staff-panel-head">
      <h2>${esc(r.semester)} 學期</h2>
      <span class="event-status ${stage===1 || stage===4 ? "open" : "soon"}">${stateLabel}</span><span class="spacer"></span>
    </div>
    <div data-current-round="${esc(r.id)}" data-stage="${stage}">
      ${roundOverview(r,stage)}
      <div class="round-work">
        ${stage===0 ? setupPreview(r) : ""}
        ${stage===2 ? publishPanel(r,apps.length) : ""}
        ${stage>=3 ? tabs : ""}
        ${stage===3 ? reconcileHTML(r,lists) : ""}
        ${stage===4 ? `<div data-roster="final">
          <div class="round-tools"><p class="form-hint">${r.finalizedAt ? roundTime(r.finalizedAt)+" 定案" : "最終名單"}</p><span class="spacer"></span>${listActions("final")}</div>
          ${editableTable("final",FINAL_COLS,finals,{noDelete:true,empty:"沒有資料"})}
        </div>` : ""}
        ${stage || apps.length ? applicationList(r,apps,stage) : ""}
      </div>
      ${stage===3 ? "" : `<div class="round-bottom"><a href="members.html">前往會員名單 →</a>${newRound}</div>`}
    </div>
    <div data-history hidden></div>
  </div>`;
}

function appCols(r, decOf) {
  const qs = (r?.questions || []).map((q,i)=>typeof q==="string" ? {id:"q"+i,label:q} : q);
  return [
    { key: "name", label: "姓名", type: "view" },
    { key: "createdAt", label: "申請時間", type: "view", text: a => roundTime(a.createdAt) },
    { key: "sid", label: "學號", type: "view" }, { key: "dept", label: "系級", type: "view" },
    { key: "email", label: "Email", type: "view" },
    ...qs.map(q => ({ key:q.id, label:q.label, type:"view", multiline:true, text:a=>{
      const answer=a.answers?.[q.id];
      return Array.isArray(answer) ? answer.join("、") : answer || "";
    }})),
    { key: "_dec", label: r && r.published ? "結果" : "匯入的結果", type: "view", text: a => r && r.published ? RESULT_LABEL[a.result || "none"] : (RESULT_LABEL[decOf(a.sid)] || "—") },
  ];
}
function feeCols() {
  return [
    { key: "name", label: "姓名", type: "view" }, { key: "sid", label: "學號", type: "view" }, { key: "dept", label: "系級", type: "view" },
    { key: "feeLast5", label: "末五碼", type: "view" },
    { key: "feeTransferAt", label: "匯款時間", type: "view", text: u => fmtTransfer(u.feeTransferAt) },
    { key: "feeStatus", label: "學期社費", type: "select", options: [["unpaid", "待繳費"], ["reviewing", "已匯款・待對帳"], ["paid", "已繳清"]], text: u => FEE_STATUS[u.feeStatus || "unpaid"][0] },
  ];
}

function renderMembershipStaff(box, old, r) {
  box.innerHTML = membershipStaffHTML(r);
  const view = box.querySelector("[data-public-view]");
  const toggle = show => {
    view.setAttribute("aria-pressed", String(show));
    view.innerHTML = show ? "← 返回申請管理" : roundIcon("eye")+"查看社員頁";
    box.querySelector("[data-management]").hidden = show;
    box.querySelector("h1").textContent = show ? "成為社員" : "社員申請管理";
    $("#membership-system").hidden = $("#membership-status").hidden = !show;
  };
  view.onclick = () => toggle(view.getAttribute("aria-pressed") !== "true");
  if (old.querySelector('[data-public-view][aria-pressed="true"]')) toggle(true);
  bindMembershipStaff(box, r, () => PAGES.membership());

  // 同一學期內對帳後，留在原本的名單、篩選與搜尋位置。
  const previous = old.querySelector("[data-current-round]");
  const current = box.querySelector("[data-current-round]");
  if (!current || previous?.dataset.currentRound !== r.id) return;
  if (previous.dataset.stage !== current.dataset.stage) {
    if (box.getBoundingClientRect().top < 0) box.scrollIntoView({block:"start"});
    return;
  }
  for (const key of ["data-show-roster","data-fee-filter"]) {
    const active = previous.querySelector(`[${key}][aria-pressed=true]`);
    if (active) current.querySelector(`[${key}="${active.getAttribute(key)}"]`)?.click();
  }
  for (const area of current.querySelectorAll("[data-roster]")) {
    const last = previous.querySelector(`[data-roster="${area.dataset.roster}"]`);
    const input = area.querySelector(".grid-tools input");
    if (!input || !last?.querySelector(".grid-tools")) continue;
    area.querySelector(".grid-tools select").value = last.querySelector(".grid-tools select").value;
    input.value = last.querySelector(".grid-tools input").value;
    input.oninput();
    const sorted = last.querySelector("th[aria-sort]");
    if (sorted) {
      const button = area.querySelectorAll("th")[sorted.cellIndex]?.querySelector(".grid-sort");
      button?.click();
      if (sorted.getAttribute("aria-sort")==="descending") button?.click();
    }
    const frame = last.querySelector(".grid-frame");
    area.querySelector(".grid-frame").scrollTo(frame.scrollLeft,frame.scrollTop);
  }
}

function showApplication(box, r, a, cols, rerender) {
  const dialog = document.createElement("dialog");
  dialog.className = "application-dialog";
  dialog.setAttribute("aria-labelledby","application-title");
  dialog.innerHTML = `<header><h2 id="application-title">${esc(a.name)} 的申請資料</h2>
    <button class="btn-sm" type="button" autofocus>關閉</button></header>
    <dl>${cols.slice(1).map(c=>`<div><dt>${esc(c.label)}</dt><dd>${esc((c.text ? c.text(a) : a[c.key]) || "未填寫")}</dd></div>`).join("")}</dl>
    ${r.published ? "" : '<button type="button" class="btn-sm danger-btn" data-delete-app>刪除申請</button>'}`;
  dialog.querySelector("header button").onclick = () => dialog.close();
  dialog.onclose = () => dialog.remove();
  const remove = dialog.querySelector("[data-delete-app]");
  if (remove) remove.onclick = async () => {
    if (box.querySelector("#dec-member[data-dirty]")) return toast("請先儲存草稿或放棄變更");
    if (!await confirmAction("永久刪除申請","確認刪除",`確定刪除 ${a.name}（${a.sid}）的申請？刪除後無法復原。`,true)) return;
    if (!box.isConnected || currentRound()?.id!==r.id || currentRound().published) return toast("申請狀態已變更，請重新整理");
    remove.disabled = true;
    Store.remove("applications",a.id);
    if (!await Store.flush()) { remove.disabled = false; return; }
    dialog.close();
    toast("已刪除申請");
    rerender();
  };
  document.body.append(dialog);
  dialog.showModal();
}

function bindMembershipStaff(box, r, rerender) {
  const historySheet = setupSemesterTools(box,r);
  const apps = () => Store.all("applications").filter(a => a.roundId === (r && r.id));
  const cols = r ? applicationColumns(r) : [];
  const preview = box.querySelector("#dec-member");
  let winners = Store.all("decisions").filter(d => d.roundId === r?.id && d.decision === "member").map(d => upper(d.sid));
  const oldWait = Store.all("decisions").filter(d=>d.roundId===r?.id && d.rank)
    .sort((a,b)=>a.rank-b.rank).map(d=>upper(d.sid));
  let ranks = oldWait.slice();
  function refreshCandidates() {
    const eligible = eligibleApplicants(r.id);
    const selected = new Set(winners.filter(sid => eligible.has(sid)));
    const bad = winners.filter(sid => !eligible.has(sid));
    const m = [...selected], sg = [...eligible].filter(sid => !selected.has(sid));
    const old = new Set(Store.all("decisions").filter(d => d.roundId === r.id && d.decision === "member").map(d => upper(d.sid)));
    const added = m.filter(sid => !old.has(sid)).length;
    const removed = old.size - m.length + added;
    box.querySelector("#decision-count").textContent = winners.length
      ? `中選 ${m.length} 人、候補 ${ranks.filter(Boolean).length} 人` + (added || removed ? `（新增 ${added}、移出 ${removed}）` : "") +
        (bad.length ? `，無效 ${bad.length} 人` : "")
      : "匯入後可先儲存草稿，公布時才會通知中選者。";
    const bySid = new Map(apps().map(a => [upper(a.sid), a]));
    const draftCols = appCols(r, sid => selected.has(upper(sid)) ? "member" : null);
    const open = preview.querySelector("details")?.open;
    preview.innerHTML = winners.length ? `<details class="stage-more" ${open ? "open" : ""}>
      <summary>查看中選名單（${winners.length} 人）</summary>
      ${editableTable("winner-preview", draftCols, m.map(sid => bySid.get(sid)).filter(Boolean), {noDelete:true})}
      ${bad.length ? `<p class="form-hint">無法核對的學號：${bad.map(esc).join("、")}</p>` : ""}
    </details>` : "";
    const order = box.querySelector("[data-ranks]");
    order.hidden = !m.length || !sg.length;
    const limit = Math.min(10,sg.length);
    order.querySelector(".rank-grid").innerHTML = Array.from({length:limit},(_,i)=>
      `<label>第 ${i+1} 位<select data-rank="${i}"><option value="">請選擇</option>${sg.map(sid=>
        `<option value="${esc(sid)}" ${ranks[i]===sid?"selected":ranks.includes(sid)?"disabled":""}>${esc(bySid.get(sid)?.name)}・${esc(sid)}</option>`).join("")}</select></label>`
    ).join("");
    return {m,sg,bad,limit};

  }
  if (preview) {
    const state = box.querySelector("[data-draft-state]");
    state.textContent = winners.length ? "草稿已儲存，尚未公布" : "尚未匯入中選名單";
    function updateDraft() {
      preview.dataset.dirty = "1";
      state.textContent = "草稿尚未儲存";
      box.querySelector("[data-discard-draft]").hidden = false;
      // 已選匯出、全部匯出和畫面使用同一份草稿結果。
      const status = applicationColumns(r,winners,ranks.slice()).at(-1);
      cols[cols.length-1] = status;
      const byId = new Map(apps().map(a=>[String(a.id),a]));
      for (const tr of box.querySelectorAll("[data-table=applications] tbody tr")) {
        tr.lastElementChild.textContent = status.text(byId.get(tr.dataset.id));
      }
      box.querySelector(".round-apps .grid-tools input")?.oninput();
      refreshCandidates();
      box.querySelector("#publish-msg").textContent = "";
    }
    bindWinnerImport(box, r, ids => {
      winners = ids;
      ranks = ranks.filter(sid=>sid && !ids.includes(sid));
      updateDraft();
    });
    box.querySelector("[data-ranks]").onchange = e => {
      const i = Number(e.target.dataset.rank);
      ranks[i] = e.target.value;
      while (ranks.length && !ranks.at(-1)) ranks.pop();
      updateDraft();
      box.querySelector(`[data-rank="${i}"]`)?.focus();
    };
    refreshCandidates();
  }
  if (r) {
    gridTools(box,"applications",cols,apps(),"申請名單_"+r.semester);
    gridTools(box,"final",FINAL_COLS,r.finalMembers || [],"最終名單_"+r.semester);
    for (const btn of box.querySelectorAll("[data-show-roster]")) btn.onclick = () => {
      for (const other of box.querySelectorAll("[data-show-roster]")) other.setAttribute("aria-pressed",String(other===btn));
      for (const pane of box.querySelectorAll("[data-roster]")) pane.hidden = pane.dataset.roster !== btn.dataset.showRoster;
    };
  }
  if (r?.published && !r.finalized) {
    const {chosen,waiting}=roundLists(r);
    gridTools(box,"waiting",WAIT_COLS,waiting,"候補名單_"+r.semester);
    const filterFees = gridTools(box,"users",feeCols(),chosen,"社費_"+r.semester,{
      eligible:u=>u.feeStatus==="reviewing" && !!u.feeLast5 && !!u.feeTransferAt && r.semesterFee>0,
      amount:()=>Number(r.semesterFee), render:rerender,
      note:"請確認每筆都已入帳。只更新社費狀態，不會定案或公布名單。",
      confirm:async u=>{
        if(Store.live) return Api.confirmSemesterFee(u,r);
        const now=currentRound(), item=roundLists(now).chosen.find(x=>x.id===u.id);
        if(now.id!==r.id || now.finalized || item?.feeStatus!=="reviewing" || item.feeLast5!==u.feeLast5 || item.feeTransferAt!==u.feeTransferAt) return false;
        Store.update("users",u.id,{feePaid:true,feeStatus:"paid"});
        return Store.flush();
      }
    });
    const filters = box.querySelectorAll("[data-fee-filter]");
    for (const btn of filters) btn.onclick = () => {
      for (const other of filters) other.setAttribute("aria-pressed",String(other===btn));
      const group = btn.dataset.feeFilter;
      filterFees?.(u=>group==="all" || feeGroup(r,u)===group);
    };
    for (const el of box.querySelectorAll("[data-k=feeStatus]")) {
      const u = Store.get("users",el.closest("tr").dataset.id);
      el.setAttribute("aria-label",u.name + " 的社費狀態");
    }
  }
  bindTables(box, {
    onEdit: (t, id, k, v) => { if (t === "users" && k === "feeStatus") { Store.update("users", id, { feeStatus: v, feePaid: v === "paid" }); return false; } return true; },
    after: () => rerender(),
  });
  box.addEventListener("click", async e => {
    const t = e.target;
    const link = t.closest("[data-app]");
    if (link) return showApplication(box,r,Store.get("applications",link.dataset.app),cols,rerender);
    if (t.closest("[data-discard-draft]")) {
      if (await confirmAction("放棄未儲存的變更","放棄變更","將還原到上次儲存的名單。",true)) rerender();
      return;
    }
    const cp = t.closest("[data-copy]"), ex = t.closest("[data-export]");
    if (cp || ex) {
      const which = (cp || ex).dataset.copy || (cp || ex).dataset.export;
      if (which === "pastMembers" || which === "pastApps") {
        const sheet = historySheet?.(which);
        if (!sheet) return;
        return cp ? copySheet(sheet.cols, sheet.rows) : downloadSheet(sheet.name, sheet.cols, sheet.rows);
      }
      const now = currentRound();
      const [sheetCols, rows, name] = which === "apps" ? [cols, apps(), `學期社員申請_${r.semester}`]
        : which === "waiting" ? [WAIT_COLS, roundLists(now).waiting, `候補名單_${r.semester}`]
        : which === "final" ? [FINAL_COLS, now.finalMembers || [], `學期社員名單_${r.semester}`]
        : [feeCols(), roundLists(now).chosen, `學期社費_${r.semester}`];
      return cp ? copySheet(sheetCols, rows) : downloadSheet(name, sheetCols, rows);
    }
    if (preview?.dataset.dirty && t.closest("[data-edit-round],[data-new-round]")) return toast("請先儲存草稿或放棄變更");
    if (t.closest("[data-edit-round]")) {
      return openEditor({ title: "編輯申請設定", fields: ROUND_FIELDS, value: r,
        onSave: v => { Store.setSetting("apply", { ...r, ...v }); return storageOk() ? rerender : false; } });
    }
    if (t.closest("[data-new-round]")) {
      if (r && !r.finalized && !await confirmAction("建立新學期", "繼續建立", "本期尚未定案。開新學期後本期將僅供查閱，確定繼續？")) return;
      return openEditor({ title: "開新一輪申請", saveLabel: "建立", fields: ROUND_FIELDS,
        value: { semester: "", semesterFee: r ? r.semesterFee : 2000, intro: r ? r.intro : "", questions: r?.questions || [] },
        onSave: v => {
          Store.setSetting("apply", { ...v, id: `round-${Date.now().toString(36)}`, published: false });
          if (!storageOk()) return false;
          return () => {
            toast("已建立新學期，可切換學期篩選查看歷屆名單");
            rerender();
          };
        } });
    }
    const saveLists = async (m, sg, publish) => {
      if (Store.live) {
        const previous = Store.all("decisions").filter(d => d.roundId === r.id && d.decision === "member").map(d => upper(d.sid));
        return Api.saveDecisions(r.id, m, previous, publish, ranks.slice(), oldWait);
      }
      const d = Store.all("decisions");
      const previous = d.slice();
      for (let i = d.length - 1; i >= 0; i--) if (d[i].roundId === r.id) d.splice(i, 1);
      m.forEach(sid => d.push({ id: `d-${r.id}-${sid}`, roundId: r.id, sid, decision: "member" }));
      sg.forEach(sid => d.push({ id: `d-${r.id}-${sid}`, roundId: r.id, sid, rank:ranks.indexOf(sid)+1 || null, decision: "single" }));
      const result = !Store.save() ? {ok:false} : publish ? await Api.staffPublish(r.id) : {ok:true};
      if (!result.ok) {
        d.splice(0, d.length, ...previous);
        Store.save();
      }
      return result;
    };
    const commit = async (m, sg, publish) => {
      const msg = box.querySelector("#publish-msg");
      if (Array.from(ranks).some(sid=>!sg.includes(sid)) || new Set(ranks).size!==ranks.length ||
          (publish && ranks.length!==Math.min(10,sg.length))) {
        msg.textContent = "請依序排定候補，不可跳號或重複。公布前須選滿 "+Math.min(10,sg.length)+" 位。";
        return;
      }
      const controls = box.querySelectorAll("[data-rank],[data-save-decisions],[data-publish],[data-import-winners],[data-discard-draft],[data-edit-round],[data-new-round],[data-app]");
      controls.forEach(el => el.disabled = true);
      try {
        const result = await saveLists(m, sg, publish);
        if (result.ok) return result;
        box.querySelector("#publish-msg").textContent = ({
          bad_rank:"請重新核對候補順位。", overdue:"請設定尚未截止的繳費時間。",
          changed:"其他幹部已修改名單，請重新整理後再核對。",
          still_open:"申請尚未截止，不能公布", already_published:"已公布，請重新整理。",
          not_applied:"申請資料已變動，請重新核對學號。"
        })[result.code] || "無法確認儲存結果，請保留內容並重新核對。";
      } catch { box.querySelector("#publish-msg").textContent = "連線中斷，請先保留名單並確認儲存結果。"; }
      finally { controls.forEach(el => el.disabled = false); }
    };
    const badText = bad => `有 ${bad.length} 個學號不在本期有效申請名單內，請重新匯入。`;
    if (t.closest("[data-save-decisions]")) {
      const { m, sg, bad } = refreshCandidates();
      if (bad.length) { box.querySelector("#publish-msg").textContent = badText(bad); return; }
      if (!m.length && !await confirmAction("清空錄取草稿", "清空草稿", "確定清空草稿並清除候補順位？", true)) return;
      if (!await commit(m, sg, false)) return;
      toast(`已儲存：學期社員 ${m.length} 人、候補 ${ranks.filter(Boolean).length} 人（還沒公布）`);
      rerender();
      return;
    }
    const pub = t.closest("[data-publish]");
    if (pub) {
      if (!winners.length) { box.querySelector("#publish-msg").textContent="尚未匯入中選者，不能公布。"; return; }
      const expected = Math.min(10,eligibleApplicants(r.id).size-winners.length);
      if (ranks.length!==expected || Array.from(ranks).some(x=>!x)) return toast("請依順序選滿 "+expected+" 位候補");
      const snapshot = ranks.join();
      if (r.semesterFee && (!r.feeDue || NOW()>=endOfDay(r.feeDue))) return toast("請先設定尚未截止的繳費時間");
      if (r.semesterFee && !bankReady()) return toast("請先完成收款設定再公布");
      const { m, sg, bad } = refreshCandidates();
      const msg = box.querySelector("#publish-msg");
      const problem = bad.length ? badText(bad) : !m.length ? "尚未匯入中選者，不能公布。請先匯入中選名單。" : "";
      msg.textContent = problem;
      if (problem) return;
      if (!await confirmAction("公布錄取結果", "確認公布", `將儲存名單並通知 ${m.length} 位中選者，${ranks.length} 位候補暫時不會收到通知。\n接下來請核對社費，定案後才會更新社員身分。`)) return;
      const latest = refreshCandidates();
      if (ranks.join()!==snapshot || !pub.isConnected || latest.bad.length || latest.m.join()!==m.join() || latest.sg.join()!==sg.join()) return toast("名單已變更，請重新確認");
      const res = await commit(m, sg, true);
      if (!res) return;
      toast(`已公布：中選 ${res.member} 人、候補 ${ranks.length} 人，接著對帳`);
      return rerender();
    }
    const fin = t.closest("[data-finalize]");
    if (fin) {
      const {chosen,singles,expired} = roundLists(r);
      if (!await confirmAction("學期名單定案", "確認定案", `${r.semester} 學期共有 ${chosen.length} 位學期社員、${singles} 位單堂社員、${expired} 位繳費逾期非社員。定案後會更新會員身分並通知單堂社員。`) || !fin.isConnected) return;
      fin.disabled = true;
      const res = await Api.staffFinalize(r.id);
      toast(res.ok ? `已儲存最終名單：學期社員 ${res.member} 人` : "還有人未繳清，不能定案");
      return rerender();
    }
  });
}

async function readWinnerSheet(file, round) {
  if (!/\.xlsx$/i.test(file.name) || !file.size || file.size > 5 * 1024 * 1024)
    throw new Error("請選擇 5 MB 以內的 .xlsx 中選名單。");
  await loadXlsx();
  if (!window.XLSX) throw new Error("無法載入 Excel 工具，請稍後再試。");
  let book, sheet, range;
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes[0] !== 80 || bytes[1] !== 75) throw new Error();
    book = XLSX.read(bytes, { type:"array", sheets:0, sheetRows:10002, cellHTML:false, cellStyles:true });
    sheet = book.Sheets[book.SheetNames[0]];
    range = XLSX.utils.decode_range(sheet["!fullref"] || sheet["!ref"]);
  } catch {
    throw new Error("無法讀取檔案，請使用未加密的 Excel 活頁簿。");
  }
  if (book.SheetNames.length !== 1) throw new Error("請只保留一張中選名單工作表。");
  if (range.e.r > 10000) throw new Error("名單超過 10,000 列，請移除多餘的空白列。");
  const cell = (row, col) => sheet[XLSX.utils.encode_cell({r:row, c:col})];
  const value = (row, col) => String(cell(row,col)?.v ?? "").normalize("NFKC").trim();
  const headers = [];
  for (let col=range.s.c; col<=range.e.c; col++) {
    if (value(range.s.r,col)==="學號") headers.push(col);
  }
  const bare = !headers.length && range.s.c===range.e.c;
  if (!bare && headers.length!==1) throw new Error("請保留一個「學號」欄，或只提供一欄中選學號。");
  const sidCol = bare ? range.s.c : headers[0];
  const eligible = eligibleApplicants(round.id);
  const winners = new Set(), invalid = [];
  let duplicates = 0;
  // 忽略真正的空白列。其他欄有資料卻漏填學號時，整份退回核對。
  const populated = new Set();
  for (const key of Object.keys(sheet)) {
    if (key.startsWith("!")) continue;
    if (sheet[key].f || String(sheet[key].v ?? "").trim()) populated.add(XLSX.utils.decode_cell(key).r);
  }
  for (let row=range.s.r+(bare ? 0 : 1); row<=range.e.r; row++) {
    if (!populated.has(row)) continue;
    if (sheet["!rows"]?.[row]?.hidden)
      throw new Error("工作表含隱藏的資料列，請只保留中選者並顯示所有列後重新匯入。");
    const sid = upper(value(row,sidCol));
    if (cell(row,sidCol)?.f || !/^[A-Z]\d{9}$/.test(sid) || !eligible.has(sid)) invalid.push(row+1);
    else if (winners.has(sid)) duplicates++;
    else winners.add(sid);
  }
  if (invalid.length) throw new Error(`第 ${invalid.slice(0,8).join("、")}${invalid.length>8?" 等":""} 列學號無法核對，請填入本期有效申請者的學號，勿使用公式。`);
  if (!winners.size) throw new Error("名單沒有中選學號。");
  return { ids:[...winners], waiting:eligible.size-winners.size, duplicates };
}

function bindWinnerImport(box, round, onImport) {
  const button = box.querySelector("[data-import-winners]");
  const picker = box.querySelector("[data-winner-file]");
  const msg = box.querySelector("[data-import-msg]");
  button.onclick = () => picker.click();
  picker.onchange = async () => {
    const file = picker.files[0];
    picker.value = "";
    if (!file || button.disabled) return;
    const actions = box.querySelectorAll("[data-save-decisions],[data-publish],[data-discard-draft],[data-app],[data-new-round],[data-edit-round]");
    actions.forEach(el => el.disabled = true);
    const active = () => button.isConnected && !button.closest("[hidden]") && currentRound()?.id === round.id;
    button.disabled = true;
    msg.textContent = "正在核對本期申請名單…";
    try {
      const {ids, waiting, duplicates} = await readWinnerSheet(file, round);
      msg.textContent = "";
      if (!active()) return toast("名單或學期已變更，請重新匯入。");
      const summary = `中選 ${ids.length} 人、未中選 ${waiting} 人` + (duplicates ? `，已合併 ${duplicates} 筆重複學號` : "");
      if (!await confirmAction("匯入中選名單", "帶入草稿", `${summary}。${waiting===0?"本期所有有效申請者都會中選，請確認是否正確。":""}檔案內所有學號都將列為中選，不讀取結果欄。帶入後取代目前草稿，尚不會儲存或公布。`)) return;
      if (!active()) return toast("名單或學期已變更，請重新匯入。");
      onImport(ids);
      msg.textContent = `已帶入 ${file.name}，請核對名單。`;
    } catch (error) {
      msg.textContent = `${error.message} 原名單未變更。`;
    } finally {
      actions.forEach(el => el.disabled = false);
      button.disabled = false;
    }
  };
}

function setupSemesterTools(box, current) {
  if (!current) return;
  const head = box.querySelector(".staff-panel-head");
  const status = head.querySelector(".event-status");
  const title = head.querySelector("h2");
  const label = title.textContent;
  head.insertAdjacentHTML("beforeend", `<select class="term-filter" aria-label="篩選社員申請學期" data-term>
    ${staffRounds().map(r=>`<option value="${esc(r.id)}">${esc(r.semester)} · ${esc(r.openAt?.slice(0,10))}${r.id===current.id?"（本期）":""}</option>`).join("")}
    </select>`);
  const select = head.querySelector("[data-term]");
  select.value=current.id;
  styleTermMenu(select);
  const live = box.querySelector("[data-current-round]");
  const history = box.querySelector("[data-history]");
  let sheets = {};
  select.onchange = () => {
    const id = select.value;
    const past = id !== current.id;
    live.hidden = past;
    status.hidden = past;
    history.hidden = !past;
    title.textContent = past ? "歷屆社員申請" : label;
    history.replaceChildren();
    sheets = {};
    if (!past) return;
    const round = staffRounds().find(item => item.id === id);
    if (!round) return;
    const apps = Store.all("applications").filter(a=>a.roundId===id);
    const decisions = new Map(Store.all("decisions").filter(d=>d.roundId===id).map(d=>[upper(d.sid),d.decision]));
    const historyRows = Store.all("decisions").filter(d=>d.roundId===id);
    const result = a => {
      const d = historyRows.find(row=>upper(row.sid)===upper(a.sid));
      if (d?.expired) return "繳費逾期・非社員";
      return RESULT_LABEL[a.result] || (d?.decision==="member" ? "中選" : d?.rank ? "候補第 "+d.rank+" 位" : d ? "未中選" : "未定");
    };
    const cols = appCols(round, sid => decisions.get(upper(sid)));
    cols[cols.length-1] = { key:"_dec", label:"結果", type:"view", text:result };
    const members = apps.filter(a => a.result === "member" || a.result === "single");
    sheets.pastMembers = {
      name:`會員資料表_${round.semester}`, rows:members,
      cols:[...FINAL_COLS, {key:"result",label:"當期身分",type:"view",text:result}]
    };
    sheets.pastApps = { name:`社員申請_${round.semester}`, rows:apps, cols };
    const table = (key, title, empty) => {
      const {cols, rows} = sheets[key];
      return `<div class="round-tools"><h3>${title}（${rows.length} 人）</h3><span class="spacer"></span>${rows.length ? listActions(key) : ""}</div>
        ${editableTable(key,cols,rows,{noDelete:true,empty})}`;
    };
    history.innerHTML = `<p class="form-hint">${esc(round.semester)} · 僅供查閱，資料依當期申請紀錄顯示。</p>
      ${table("pastMembers","會員資料表","當期沒有已記錄的社員身分，請查看申請名單。")}
      ${table("pastApps","申請名單","這個學期沒有申請紀錄。")}`;
    for(const [key,sheet] of Object.entries(sheets)) gridTools(history,key,sheet.cols,sheet.rows,null);
  };
  return key => sheets[key];
}

function questionTools(root, round) {
  root.innerHTML = `<button type="button" class="btn-sm caramel">＋ 新增問題</button>`;
  const add = root.querySelector("button");
  function append(q) {
    const card=document.createElement("div");
    card.className="question-card";
    card.dataset.key=q.id;
    card.innerHTML=`<header><b></b><button type="button" class="btn-sm danger-btn">刪除問題</button></header>
      <input type="text" aria-label="題目" placeholder="輸入題目" required maxlength="200" value="${esc(q.label)}">
      <select aria-label="題型"><option value="short">簡答</option><option value="long">段落</option><option value="single">單選</option><option value="multi">複選</option></select>
      <label>選項（每行一個）<textarea rows="3" placeholder="選項一&#10;選項二">${esc((q.options||[]).join("\n"))}</textarea></label>
      <footer><label><input type="checkbox" ${q.required?"checked":""}>必填</label></footer>`;
    const type=card.querySelector("select"), options=card.querySelector("textarea");
    type.value=q.type;
    type.onchange=()=>{
      const choice=["single","multi"].includes(type.value);
      options.parentElement.hidden=!choice;
      options.required=choice;
    };
    type.onchange();
    card.querySelector("button").onclick=()=>{
      card.remove();
      number();
      root.dispatchEvent(new Event("input",{bubbles:true}));
    };
    root.insertBefore(card,add);
    number();
    return card;
  }
  function number() {
    root.querySelectorAll("header b").forEach((b,i)=>b.textContent="問題 "+(i+1));
  }
  applicationQuestions(round).forEach(append);
  add.onclick=()=>append({id:"q"+crypto.randomUUID(),label:"",type:"short"}).querySelector("input").focus();
  return ()=>{
    const result=[];
    for (const card of root.querySelectorAll(".question-card")) {
      const label=card.querySelector("input").value.trim(), type=card.querySelector("select").value;
      if (!label || profileQuestion(label)) { toast("請填寫題目，並避開帳號已提供的資料"); return null; }
      const options=["single","multi"].includes(type) ? card.querySelector("textarea").value.split("\n").map(x=>x.trim()).filter(Boolean) : [];
      if (["single","multi"].includes(type) && (options.length<2 || new Set(options).size!==options.length)) {
        toast("請提供至少兩個選項，且不能重複"); return null;
      }
      result.push({id:card.dataset.key,label,type,options,required:card.querySelector("input[type=checkbox]").checked});
    }
    return result;
  };
}
