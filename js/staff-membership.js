/* ---------- 幹部區 ---------- */
const ROUND_FIELDS = [
  { key: "semester", label: "學期", required: true },
  { key: "memberLimit", label: "學期社員名額", type:"number", hint:"留空表示不限名額。中選人數可少於名額，超過時無法公布。候補不計入名額。" },
  { key: "semesterFee", label: "學期社費", type: "number" },
  { key: "openAt", label: "開放時間", type: "datetime-local", required: true },
  { key: "closeAt", label: "截止時間", type: "datetime-local", required: true },
  { key: "publishAt", label: "預計公布結果", type: "datetime-local" },
  { key: "feeDue", label: "社費繳費期限", type: "datetime-local", required:true, hint:"台灣時間。逾期未送出繳費資料將取消申請，依順位自動遞補。" },
  { key: "intro", label: "申請頁說明", type: "textarea", rows: 4 },
  { key: "questions", label: "表單問題工具", type: "questions" },
];
const upper = v => String(v || "").toUpperCase();
// 本輪名單對應到的帳號：chosen 中選、waiting 有順位且仍在等候者
function roundLists(r) {
  const bySid = new Map(Store.all("users").filter(u=>u.sid && u.role!=="staff").map(u=>[upper(u.sid),u]));
  const rows = Store.all("decisions").filter(d=>d.roundId===r.id && bySid.has(upper(d.sid))).map(d=>({d,u:bySid.get(upper(d.sid))}));
  const order = { reviewing: 0, unpaid: 1, paid: 2 };
  const feeRow = ({d,u}) => ({...u, payBy:d.payBy || r.feeDue, promoted:d.promoted,
    rank:d.rank, offerRequested:d.offerRequested, expired:!!d.expired});
  const chosen = rows.filter(x=>x.d.decision==="member" && !x.d.expired).map(feeRow)
    .sort((a,b)=>order[a.feeStatus || "unpaid"] - order[b.feeStatus || "unpaid"]);
  const expired = rows.filter(x=>x.d.expired).map(feeRow);
  return {
    chosen, feeRows:chosen.concat(expired), expired:expired.length,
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
  const {chosen, waiting, feeRows} = lists;
  const counts = {reviewing:0, unpaid:0, overdue:0, paid:0};
  chosen.forEach(u => counts[feeGroup(r,u)]++);
  const left = chosen.length - counts.paid;
  const pending = [
    counts.reviewing && `${counts.reviewing} 筆匯款待核對`,
    counts.unpaid && `${counts.unpaid} 人尚未送出匯款資料`,
    counts.overdue && `${counts.overdue} 人逾期，請重新整理確認遞補結果`,
  ].filter(Boolean).join("，");
  return `<div data-roster="fees">
      ${editableTable("users", feeCols(), feeRows, { noDelete:true, empty:"目前沒有中選者。", rowClass:u=>(u.expired ? "fee-expired" : feeGroup(r,u))+(u.promoted ? " promoted" : "") })}
      ${feeRows.length ? '<p data-no-fees class="empty">沒有符合條件的款項。</p>' : ""}
    </div>
    <div data-roster="waiting" hidden>
      <div class="round-tools"><p class="form-hint">有名額時依順位自動遞補並寄信，繳費期限為遞補後 48 小時。</p><span class="spacer"></span>${waiting.length ? listActions("waiting") : ""}</div>
      ${editableTable("waiting", WAIT_COLS, waiting, { noDelete:true, empty:"目前沒有候補者。" })}
    </div>
    <div class="round-finalize">
      <div><b>已繳清 ${counts.paid} / ${chosen.length} 人</b>
        <p class="form-hint">${!chosen.length && !lists.expired ? "尚無中選者，無法定案。" : left ? pending+"。" : `定案後，${lists.singles} 人成為單堂社員，逾期的 ${lists.expired} 人為非社員。`}</p>
      </div>
      <button class="btn-sm dark" data-finalize type="button" ${left || (!chosen.length && !lists.expired) ? "disabled" : ""}>確認名單並定案</button>
    </div>`;
}

function roundSteps(stage) {
  const steps = ["申請設定", "開放申請", "公布結果", "社費對帳", "名單定案"];
  return `<ol class="round-steps" aria-label="本期進度">${steps.map((label,i)=>`<li ${i===stage ? 'aria-current="step"' : ""} class="${i<stage ? "done" : ""}"><b>${i<stage ? "✓" : i+1}</b>${label}</li>`).join("")}</ol>`;
}

function roundOverview(r, stage) {
  const fields = [
    ["calendar",r.published ? "已公布" : "預計公布",r.published ? roundTime(r.publishedAt) : membershipDate(r.publishAt)],
    ["fee","學期社費","NT$ " + Number(r.semesterFee || 0).toLocaleString("zh-TW")],
    ["clock",stage===3 ? "原繳費期限" : "繳費期限",membershipDate(r.feeDue)],
  ];
  return `<div class="round-overview">
    ${roundSteps(stage)}
    <div class="round-settings">
      <dl id="round-dates">
        <div class="${stage < 2 ? "key-date" : ""}"><dt>${roundIcon("calendar")}申請期間</dt><dd>${applicationPeriodHTML(r)}</dd></div>
        ${fields.map(([icon,label,value],i)=>`<div class="${i===[-1,-1,0,2,0][stage] ? "key-date" : ""}"><dt>${roundIcon(icon)}${label}</dt><dd>${esc(value || "未設定")}</dd></div>`).join("")}
      </dl>
      ${stage>0 ? '<button type="button" data-times aria-controls="round-dates" aria-expanded="false">完整時程</button>' : ""}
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
    </div>
    <p class="form-hint">請分別上傳 .xlsx 檔，每列一個學號，多欄時請保留「學號」欄。候補依 Excel 列順序排列，人數不限，沒有候補可直接公布。</p>
    <p class="round-warning" data-limit-warning role="status" hidden></p>
    ${total>eligible ? `<p class="round-warning">${total-eligible} 筆申請無法核對帳號與學號，未列入有效申請。請查看上方申請名單。</p>` : ""}
    <p role="status" data-import-msg></p>
    <div class="import-list">
      <div id="dec-member"></div>
      <button type="button" class="btn-sm dark" aria-label="匯入中選名單" data-import-winners>${roundIcon("import")}匯入<span>中選名單</span></button>
      <input hidden type="file" accept=".xlsx" aria-label="匯入中選名單 Excel" data-winner-file>
    </div>
    <div class="import-list" data-ranks>
      <div class="rank-table"></div>
      <button type="button" class="btn-sm dark" aria-label="匯入候補名單" data-import-waiting>${roundIcon("import")}匯入<span>候補名單</span></button>
      <input hidden type="file" accept=".xlsx" aria-label="匯入候補名單 Excel" data-waiting-file>
    </div>
    <div class="publish-actions"><button class="btn-sm caramel" data-publish type="button">公布結果</button></div>
    <p id="publish-msg" role="status"></p>
  </div>`;
}

// 對帳期間身分尚未定案，依目前的中選／候補名單顯示與匯出。
function applicationColumns(r, winners, ranks) {
  const cols = appCols(r);
  const eligible = eligibleApplicants(r.id);
  const decisions = Store.all("decisions").filter(d => d.roundId === r.id);
  const selected = new Set(winners || decisions.filter(d=>d.decision==="member").map(d=>upper(d.sid)));
  const bySid = new Map(decisions.map(d=>[upper(d.sid),d]));
  const rankOf = sid=>ranks ? ranks.indexOf(sid)+1 : bySid.get(sid)?.rank;
  const group = a=>{
    const sid = upper(a.sid);
    const d = bySid.get(sid);
    if (d?.expired) return "繳費逾期・非社員";
    if (r.finalized) return RESULT_LABEL[a.result || "none"];
    if (!eligible.has(sid)) return "待核對";
    if (selected.has(sid)) return d?.promoted ? "已遞補" : "中選";
    if (rankOf(sid)) return "候補";
    if (winners || d?.decision==="single") return "未中選";
    return "已申請";
  };
  cols[cols.length-1] = {key:"_dec", label:r.finalized ? "結果" : "申請狀態", type:"view", group, text:a=>{
    const label = group(a);
    return label==="候補" ? `候補第 ${rankOf(upper(a.sid))} 位` : label;
  }};
  return cols;
}

function applicationList(r, apps, stage) {
  const cols = applicationColumns(r);
  cols[0] = {...cols[0], html:a=>`<button class="applicant-link" type="button" data-app="${esc(a.id)}" aria-label="查看 ${esc(a.name)} 的申請資料">${esc(a.name || "未填姓名")}${roundIcon("arrow")}</button>`};
  const download = apps.length ? `<button type="button" class="btn-sm" aria-label="匯出申請名單" data-export="apps">${roundIcon("export")}匯出<span>申請名單</span></button>` : "";
  const filter = stage>=2 && apps.length ? '<select data-app-filter aria-label="篩選申請狀態"></select>' : "";
  const table = `
    ${editableTable("applications",cols,apps,{noDelete:true,empty:stage<2 ? "尚未收到申請。收到後，名單會顯示在這裡。" : "本期沒有申請紀錄。"})}
    ${apps.length ? '<p class="empty" data-no-apps>找不到符合條件的申請。</p>' : ""}`;
  if (stage>=3) return `<div class="round-apps" data-roster="apps" hidden>
    <div class="round-tools">${filter}<span class="spacer"></span>${download}</div>${table}
  </div>`;
  return `<div class="round-apps import-list" data-roster="apps">
    <details class="stage-more"><summary>申請名單（${apps.length} 人）</summary>
      ${filter ? `<div class="round-tools">${filter}</div>` : ""}${table}
    </details>${download}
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
  const stateLabel = ["尚未開放","申請中","待公布","對帳中","已定案"][stage];
  const apps = Store.all("applications").filter(a=>a.roundId===r.id);
  const lists = stage===3 ? roundLists(r) : null;
  const finals = r.finalMembers || [];
  const rosters = lists ? [["fees","中選",lists.chosen.length],["waiting","候補",lists.waiting.length]] : [["final","學期社員",finals.length]];
  rosters.push(["apps","申請名單",apps.length]);
  const tabs = `<div class="roster-switch" role="group" aria-label="切換名單">${rosters.map(([id,label,n],i)=>`<button type="button" data-show-roster="${id}" aria-pressed="${i===0}">${label} <b>${n}</b></button>`).join("")}</div>`;
  return head + `<div class="staff-panel" data-management>
    <div class="staff-panel-head">
      <h2>${esc(r.semester)} 學期</h2>
      <span class="form-hint" data-member-limit>學期社員名額：${r.memberLimit ? esc(r.memberLimit)+" 人" : "不限"}</span>
      <span class="event-status ${stage===1 || stage===4 ? "open" : "soon"}">${stateLabel}</span><span class="spacer"></span>
    </div>
    <div data-current-round="${esc(r.id)}" data-stage="${stage}">
      ${roundOverview(r,stage)}
      <div class="round-work">
        ${stage<3 && (stage || apps.length) ? applicationList(r,apps,stage) : ""}
        ${stage===0 ? setupPreview(r) : ""}
        ${stage===2 ? publishPanel(r,apps.length) : ""}
        ${stage>=3 ? tabs : ""}
        ${stage===3 ? reconcileHTML(r,lists) : ""}
        ${stage===4 ? `<div data-roster="final">
          <div class="round-tools"><p class="form-hint">${r.finalizedAt ? roundTime(r.finalizedAt)+" 定案" : "最終名單"}</p><span class="spacer"></span>${listActions("final")}</div>
          ${editableTable("final",FINAL_COLS,finals,{noDelete:true,empty:"沒有資料"})}
        </div>` : ""}
        ${stage>=3 ? applicationList(r,apps,stage) : ""}
      </div>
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
    { key: "feeStatus", label: "學期社費", type: "select", options: [["unpaid", "待繳費"], ["reviewing", "已匯款・待對帳"], ["paid", "已繳清"]],
      readOnly:u=>u.expired, text:u=>u.expired ? "繳費逾期" : FEE_STATUS[u.feeStatus || "unpaid"][0] },
    { key:"payBy", label:"個人繳費期限", type:"view", text:u=>membershipDate(u.payBy) || "未設定" },
    { key:"_offer", label:"遞補通知", type:"view", text:u=>!u.promoted ? "—" :
      (u.rank ? `候補第 ${u.rank} 位・` : "") + (u.offerRequested ? "已排入寄送" : Store.live ? "未排入，請核對資料" : "預覽不寄信") },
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
  const times = box.querySelector("[data-times]");
  if (times) times.onclick = () => {
    const open = times.getAttribute("aria-expanded")==="false";
    times.setAttribute("aria-expanded",String(open));
    times.textContent = open ? "收合時程" : "完整時程";
  };

  // 同一學期內對帳後，留在原本的名單、篩選與搜尋位置。
  const previous = old.querySelector("[data-current-round]");
  const current = box.querySelector("[data-current-round]");
  if (!current || previous?.dataset.currentRound !== r.id) return;
  if (previous.dataset.stage !== current.dataset.stage) {
    if (box.getBoundingClientRect().top < 0) box.scrollIntoView({block:"start"});
    return;
  }
  if (previous.querySelector('[data-times][aria-expanded=true]')) times?.click();
  for (const selector of [".round-apps", "#dec-member", ".rank-table"]) {
    const details = current.querySelector(selector+" details");
    if (details && previous.querySelector(selector+" details[open]")) details.open = true;
  }
  const status = current.querySelector("[data-app-filter]");
  const lastStatus = previous.querySelector("[data-app-filter]")?.value;
  if (status && lastStatus && [...status.options].some(o=>o.value===lastStatus)) {
    status.value = lastStatus;
    status.onchange();
  }
  const activeRoster = previous.querySelector('[data-show-roster][aria-pressed=true]');
  if (activeRoster) current.querySelector(`[data-show-roster="${activeRoster.dataset.showRoster}"]`)?.click();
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

function showApplication(box, r, link, cols, rerender) {
  // 依目前搜尋與排序逐份查閱，關閉時把焦點還給最後查看的申請者。
  const links = [...box.querySelectorAll("[data-table=applications] tbody tr:not([hidden]) [data-app]")];
  let index = links.indexOf(link);
  if (index<0) return;
  let a;
  const dialog = document.createElement("dialog");
  dialog.className = "application-dialog";
  dialog.setAttribute("aria-labelledby","application-title");
  dialog.innerHTML = `<header><h2 id="application-title" aria-live="polite"></h2>
    <button class="btn-sm" type="button" autofocus>關閉</button></header>
    <dl></dl>
    ${r.published ? "" :
      '<button type="button" class="btn-sm danger-btn" data-delete-app>刪除申請</button>'}
    <footer>
      <button type="button" class="btn-sm" data-prev-app>← 上一份</button>
      <span aria-live="polite"></span>
      <button type="button" class="btn-sm" data-next-app>下一份 →</button>
    </footer>`;
  const prev = dialog.querySelector("[data-prev-app]");
  const next = dialog.querySelector("[data-next-app]");
  function show(i) {
    a = Store.get("applications",links[i].dataset.app);
    if (!a || !box.isConnected) { dialog.close(); return; }
    index = i;
    dialog.querySelector("h2").textContent = a.name+" 的申請資料";
    dialog.querySelector("dl").innerHTML = cols.slice(1).map(c=>
      `<div><dt>${esc(c.label)}</dt><dd>${esc((c.text ? c.text(a) : a[c.key]) || "未填寫")}</dd></div>`).join("");
    dialog.querySelector("footer span").textContent = `${i+1} / ${links.length}`;
    prev.disabled = i===0;
    next.disabled = i===links.length-1;
    dialog.scrollTop = 0;
  }
  prev.onclick = () => show(index-1);
  next.onclick = () => show(index+1);
  dialog.querySelector("header button").onclick = () => dialog.close();
  dialog.onclose = () => {
    dialog.remove();
    if (links[index].isConnected) links[index].focus({preventScroll:true});
  };
  const remove = dialog.querySelector("[data-delete-app]");
  if (remove) remove.onclick = async () => {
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
  show(index);
  dialog.showModal();
}

function bindMembershipStaff(box, r, rerender) {
  const historySheet = setupSemesterTools(box,r,openRoundEditor);
  function openRoundEditor(existing = null) {
    const title = existing ? "編輯申請設定" : "開新一輪申請";
    const panel = box.querySelector("[data-management]");
    const view = box.querySelector("[data-public-view]");
    const editor = document.createElement("section");
    editor.className = "staff-panel round-editor";
    editor.innerHTML = `<div class="staff-panel-head"><h2 tabindex="-1">${title}</h2>
      <span class="spacer"></span><button class="btn-sm" type="button" data-close>取消</button></div>
      ${roundSteps(0)}`;
    panel.hidden = view.hidden = true;
    panel.after(editor);
    openEditor({ inlineHost:editor, title, saveLabel:existing ? "更新申請設定" : "建立申請", fields:ROUND_FIELDS,
      value:existing || { semester:"", semesterFee:r?.semesterFee ?? 2000, intro:r?.intro || "", questions:r?.questions || [] },
      onCancel() {
        panel.hidden = view.hidden = false;
        panel.querySelector(existing ? "[data-edit-round]" : ".term-toggle,[data-term]:not([hidden]),[data-new-round]").focus();
      },
      onSave(v) {
        const current = currentRound();
        v.memberLimit = v.memberLimit || null;
        if (existing && current?.id !== existing.id) {
          toast("目前學期已變更，請重新整理後再編輯");
          return false;
        }
        Store.setSetting("apply", existing ? { ...current, ...v } :
          { ...v, id:`round-${Date.now().toString(36)}`, published:false });
        if (!storageOk()) return false;
        return async () => {
          toast(existing ? "已更新申請設定" : "已建立新學期，可切換學期查看歷屆名單");
          await rerender();
          $("#membership-staff").scrollIntoView({block:"start"});
        };
      }
    });
    const limitField = editor.querySelector('[name="memberLimit"]');
    limitField.min = "1";
    limitField.id = "member-limit";
    limitField.previousElementSibling.htmlFor = limitField.id;
    if (existing?.published) {
      limitField.disabled = true;
      limitField.nextElementSibling.textContent = "本期已公布結果，名額已鎖定。";
    }
    const period = document.createElement("fieldset");
    period.className = "round-period";
    period.innerHTML = `<legend>申請期間</legend><div class="period-inputs"></div>
      <p class="form-hint">台灣時間。開放申請後至最終名單定案前，幹部以外的人暫時都是非社員。</p>`;
    const inputs = period.querySelector(".period-inputs");
    for (const name of ["openAt","closeAt"]) {
      const input = editor.querySelector(`[name="${name}"]`);
      const row = input.closest(".form-row");
      input.id = "round-" + name;
      row.querySelector("label").htmlFor = input.id;
      if (name === "openAt") row.before(period);
      else inputs.insertAdjacentHTML("beforeend", "<span>~</span>");
      inputs.append(row);
    }
    if (!existing && r && !r.finalized) editor.querySelector(".modal-actions").insertAdjacentHTML("beforebegin",
      `<label class="check-line"><input type="checkbox" required>我了解 ${esc(r.semester)} 學期尚未定案，建立新一輪後，該學期將僅供查閱。</label>`);
    editor.querySelector("h2").focus({preventScroll:true});
    box.scrollIntoView({block:"start"});
  }
  const apps = () => Store.all("applications").filter(a => a.roundId === (r && r.id));
  const cols = r ? applicationColumns(r) : [];
  const filterApps = r && gridTools(box,"applications",cols,apps(),"申請名單_"+r.semester);
  const statusFilter = box.querySelector("[data-app-filter]");
  function updateAppFilter() {
    if (!statusFilter) return;
    const counts = new Map();
    for (const a of apps()) {
      const key = cols.at(-1).group(a);
      counts.set(key, (counts.get(key) || 0)+1);
    }
    const last = statusFilter.value;
    statusFilter.replaceChildren(new Option("全部狀態",""));
    for (const [label,n] of counts) statusFilter.add(new Option(`${label}（${n}）`,label));
    if (counts.has(last)) statusFilter.value = last;
    statusFilter.onchange = () => filterApps(a=>!statusFilter.value || cols.at(-1).group(a)===statusFilter.value);
    statusFilter.onchange();
  }
  updateAppFilter();
  const preview = box.querySelector("#dec-member");
  const winners = Store.all("decisions").filter(d => d.roundId === r?.id && d.decision === "member").map(d => upper(d.sid));
  const oldWait = Store.all("decisions").filter(d=>d.roundId===r?.id && d.rank)
    .sort((a,b)=>a.rank-b.rank).map(d=>upper(d.sid));
  // 保留原始順位供伺服器比對，舊順位無法核對時須重新匯入。
  const eligibleAtLoad = preview && eligibleApplicants(r.id);
  const ranks = preview ? oldWait.filter(sid=>eligibleAtLoad.has(sid) && !winners.includes(sid)) : [];
  function limitWarning(count) {
    return `中選 ${count} 人，名額上限 ${r.memberLimit} 人，超出 ${count-r.memberLimit} 人。請調整名單或名額後再公布。`;
  }
  function refreshCandidates() {
    const eligible = eligibleApplicants(r.id);
    const selected = new Set(winners.filter(sid => eligible.has(sid)));
    const bad = winners.filter(sid => !eligible.has(sid));
    const m = [...selected], sg = [...eligible].filter(sid => !selected.has(sid));
    const warning = box.querySelector("[data-limit-warning]");
    warning.hidden = !r.memberLimit || m.length <= r.memberLimit;
    warning.textContent = warning.hidden ? "" : limitWarning(m.length);
    const bySid = new Map(apps().map(a => [upper(a.sid), a]));
    const draftCols = appCols(r, sid => selected.has(upper(sid)) ? "member" : null);
    function renderList(host, title, table, ids, columns, note = "") {
      const key = ids.join();
      if (host.dataset?.list === key) return;
      if (host.dataset) host.dataset.list = key;
      const open = host.querySelector("details")?.open;
      host.innerHTML = ids.length ? `<details class="stage-more" ${open ? "open" : ""}>
        <summary>查看${title}名單（${ids.length} 人）</summary>
        ${editableTable(table, columns, ids.map(sid=>bySid.get(sid)).filter(Boolean), {noDelete:true})}
        ${note}
      </details>` : `<p class="empty-list-title">${title}名單（0 人）</p>`;
    }
    renderList(preview, "中選", "winner-preview", winners, draftCols,
      bad.length ? `<p class="form-hint">無法核對的學號：${bad.map(esc).join("、")}</p>` : "");
    const order = box.querySelector("[data-ranks]");
    const waitingCols = draftCols.slice();
    const positions = new Map(ranks.map((sid,i)=>[sid,i+1]));
    const position = a => positions.get(upper(a.sid));
    waitingCols[0] = {...draftCols[0], html:a=>`<span class="rank-number" aria-label="候補第 ${position(a)} 位">${position(a)}</span>${esc(a.name)}`};
    waitingCols[waitingCols.length-1] = {...draftCols.at(-1), text:a=>`候補第 ${position(a)} 位`};
    renderList(order.querySelector(".rank-table"), "候補", "waiting-preview", ranks, waitingCols);
    return {m,sg,bad};
  }
  if (preview) {
    async function saveImport(m, waiting) {
      const selected = new Set(m);
      const eligible = eligibleApplicants(r.id);
      const bad = m.filter(sid=>!eligible.has(sid));
      if (bad.length) throw new Error(badText(bad));
      const sg = [...eligible].filter(sid=>!selected.has(sid));
      const msg = box.querySelector("#publish-msg");
      msg.textContent = "";
      if (!await commit(m, sg, false, waiting)) return false;
      await rerender();
      return true;
    }
    bindListImport(box, r, false, () => ranks, ids => saveImport(ids, ranks));
    bindListImport(box, r, true, () => winners, ids => saveImport(winners, ids));
    if (oldWait.length!==ranks.length) {
      box.querySelector("#publish-msg").textContent = "原候補名單有學號無法核對，請重新匯入候補名單。";
    }
    refreshCandidates();
  }
  const saveLists = async (m, sg, publish, ranks) => {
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
  const commit = async (m, sg, publish, ranks) => {
    const msg = box.querySelector("#publish-msg");
    const candidates = new Set(sg);
    if (ranks.some(sid=>!candidates.has(sid)) || new Set(ranks).size!==ranks.length) {
      msg.textContent = "請核對 Excel 後重新匯入候補名單。";
      return;
    }
    const controls = publish ? box.querySelectorAll("[data-import-waiting],[data-publish],[data-import-winners],[data-edit-round],[data-term],.term-toggle,[data-app],[data-public-view]") : [];
    controls.forEach(el => el.disabled = true);
    try {
      const result = await saveLists(m, sg, publish, ranks);
      if (result.ok) return result;
      box.querySelector("#publish-msg").textContent = ({
        over_limit:"中選人數超過學期社員名額，請重新核對名額與名單。",
        bad_rank:"請重新核對候補順位。", overdue:"請設定尚未截止的繳費時間。",
        changed:"其他幹部已修改名單，請重新整理後再核對。",
        still_open:"申請尚未截止，不能公布", already_published:"已公布，請重新整理。",
        not_applied:"申請資料已變動，請重新核對學號。"
      })[result.code] || "無法確認儲存結果，請保留內容並重新核對。";
    } catch { box.querySelector("#publish-msg").textContent = "連線中斷，請先保留名單並確認儲存結果。"; }
    finally { controls.forEach(el => el.disabled = false); }
  };
  const badText = bad => `有 ${bad.length} 個學號不在本期有效申請名單內，請重新匯入。`;
  if (r) {
    gridTools(box,"final",FINAL_COLS,r.finalMembers || [],"最終名單_"+r.semester);
    for (const btn of box.querySelectorAll("[data-show-roster]")) btn.onclick = () => {
      for (const other of box.querySelectorAll("[data-show-roster]")) other.setAttribute("aria-pressed",String(other===btn));
      for (const pane of box.querySelectorAll("[data-roster]")) pane.hidden = pane.dataset.roster !== btn.dataset.showRoster;
    };
  }
  if (r?.published && !r.finalized) {
    const {feeRows,waiting}=roundLists(r);
    gridTools(box,"waiting",WAIT_COLS,waiting,"候補名單_"+r.semester);
    gridTools(box,"users",feeCols(),feeRows,"社費_"+r.semester,{
      selectable:u=>!u.expired,
      eligible:u=>!u.expired && u.feeStatus==="reviewing" && !!u.feeLast5 && !!u.feeTransferAt && r.semesterFee>0,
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
    const feeFields = feeCols();
    for (const [i,tr] of box.querySelectorAll("[data-table=users] tbody tr").entries()) {
      tr.querySelector("[data-k=feeStatus]")?.setAttribute("aria-label",feeRows[i].name+" 的社費狀態");
      for (const cell of tr.cells) cell.dataset.label = feeFields[cell.cellIndex].label;
    }
  }
  bindTables(box, {
    onEdit: (t, id, k, v) => { if (t === "users" && k === "feeStatus") { Store.update("users", id, { feeStatus: v, feePaid: v === "paid" }); return false; } return true; },
    after: () => rerender(),
  });
  box.addEventListener("click", async e => {
    const t = e.target;
    const link = t.closest("[data-app]");
    if (link) return showApplication(box,r,link,cols,rerender);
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
    if (t.closest("[data-new-round]")) return openRoundEditor();
    if (t.closest("[data-edit-round]")) return openRoundEditor(r);
    const pub = t.closest("[data-publish]");
    if (pub) {
      const { m, sg, bad } = refreshCandidates();
      const msg = box.querySelector("#publish-msg");
      const problem = bad.length ? badText(bad) : !m.length ? "尚未匯入中選者，不能公布。請先匯入中選名單。" : "";
      msg.textContent = problem;
      if (problem) return;
      if (r.memberLimit && m.length > r.memberLimit) {
        msg.textContent = limitWarning(m.length);
        return;
      }
      const snapshot = ranks.join();
      if (r.semesterFee && (!r.feeDue || NOW()>=endOfDay(r.feeDue))) {
        msg.textContent = "繳費期限未設定或已過期，請編輯申請設定。";
        return;
      }
      if (r.semesterFee && !bankReady()) { msg.textContent = "請先完成匯款與繳費設定，再公布結果。"; return; }
      const summary = `${r.semester} 學期共有 ${m.length} 位中選、${ranks.length} 位候補、${sg.length-ranks.length} 位未列入候補。`;
      if (!await confirmAction("公布錄取結果", "確認公布", `${summary}\n將儲存名單並通知中選者，其他人暫時不會收到通知。對帳定案後才會更新社員身分。`)) return;
      const latest = refreshCandidates();
      if (ranks.join()!==snapshot || !pub.isConnected || latest.bad.length || latest.m.join()!==m.join() || latest.sg.join()!==sg.join()) return toast("名單已變更，請重新確認");
      const res = await commit(m, sg, true, ranks);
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

async function readSelectionSheet(file, round, waiting) {
  if (!/\.xlsx$/i.test(file.name) || !file.size || file.size > 5 * 1024 * 1024)
    throw new Error("請選擇 5 MB 以內的 .xlsx 名單。");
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
  if (book.SheetNames.length !== 1) throw new Error("每份 Excel 請只保留一張工作表。");
  if (range.e.r > 10000) throw new Error("名單超過 10,000 列，請移除多餘的空白列。");
  const cell = (row, col) => sheet[XLSX.utils.encode_cell({r:row, c:col})];
  const value = (row, col) => String(cell(row,col)?.v ?? "").normalize("NFKC").trim();
  const headers = [], results = [], statuses = [];
  for (let col=range.s.c; col<=range.e.c; col++) {
    const label = value(range.s.r,col);
    if (label==="學號") headers.push(col);
    if (["結果","錄取結果","匯入的結果"].includes(label)) results.push(col);
    if (label==="申請狀態") statuses.push(col);
  }
  if (results.length>1 || statuses.length>1) throw new Error("結果欄重複，請只保留一個「結果」欄。");
  const resultCol = results[0] ?? statuses[0];
  const bare = !headers.length && range.s.c===range.e.c;
  if (!bare && headers.length!==1) throw new Error("請保留一個「學號」欄，或只提供一欄學號。");
  const sidCol = bare ? range.s.c : headers[0];
  const eligible = eligibleApplicants(round.id);
  const winners = new Set(), invalid = [], ranks = [], seen = new Map();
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
      throw new Error("工作表含隱藏的資料列，請顯示所有列後重新匯入。");
    const sid = upper(value(row,sidCol));
    if (cell(row,sidCol)?.f || !/^[A-Z]\d{9}$/.test(sid) || !eligible.has(sid)) {
      invalid.push(row+1);
      continue;
    }
    let status = "中選";
    if (resultCol !== undefined) {
      if (cell(row,resultCol)?.f) throw new Error(`第 ${row+1} 列結果不可使用公式。`);
      status = value(row,resultCol);
      if (/^候補第\s*\d+\s*位$/.test(status)) status = "候補";
      if (status==="學期社員") status = "中選";
      if (!results.length && ["","已申請","—"].includes(status)) status = null;
      else if (!["中選","候補","未中選"].includes(status))
        throw new Error(`第 ${row+1} 列請填「中選」、「候補」或「未中選」。`);
    }
    if (seen.has(sid)) {
      if (seen.get(sid)!==status) throw new Error(`第 ${row+1} 列學號 ${sid} 的結果與前面不同，請核對。`);
      duplicates++;
      continue;
    }
    seen.set(sid,status);
    if (status==="中選") winners.add(sid);
    if (status==="候補") ranks.push(sid);
  }
  if (invalid.length) throw new Error(`第 ${invalid.slice(0,8).join("、")}${invalid.length>8?" 等":""} 列學號無法核對，請填入本期有效申請者的學號，勿使用公式。`);
  const legacy = resultCol===undefined || [...seen.values()].every(s=>s===null);
  const ids = legacy ? [...seen.keys()] : waiting ? ranks : [...winners];
  const clearWaiting = waiting && !bare && !seen.size && populated.size===1;
  if (!ids.length && !clearWaiting) throw new Error(`名單沒有${waiting ? "候補" : "中選"}學號。`);
  return { ids, duplicates, skipped:seen.size-ids.length };
}

function bindListImport(box, round, waiting, otherList, onImport) {
  const label = waiting ? "候補" : "中選";
  const other = waiting ? "中選" : "候補";
  const button = box.querySelector(waiting ? "[data-import-waiting]" : "[data-import-winners]");
  const picker = box.querySelector(waiting ? "[data-waiting-file]" : "[data-winner-file]");
  const msg = box.querySelector("[data-import-msg]");
  button.onclick = () => picker.click();
  picker.onchange = async () => {
    const file = picker.files[0];
    picker.value = "";
    if (!file || button.disabled) return;
    const actions = box.querySelectorAll("[data-import-winners],[data-import-waiting],[data-publish],[data-app],[data-term],.term-toggle,[data-edit-round],[data-public-view]");
    actions.forEach(el => el.disabled = true);
    const active = () => button.isConnected && !button.closest("[hidden]") && currentRound()?.id === round.id;
    msg.textContent = "正在核對本期申請名單…";
    try {
      const {ids, duplicates, skipped} = await readSelectionSheet(file, round, waiting);
      msg.textContent = "";
      if (!active()) return toast("名單或學期已變更，請重新匯入。");
      const existing = new Set(otherList());
      const conflicts = ids.filter(sid=>existing.has(sid));
      if (conflicts.length) throw new Error(`${conflicts.slice(0,5).join("、")} 已在${other}名單中，請移除重複學號後重新匯入。`);
      const summary = `${label} ${ids.length} 人。` + (duplicates ? `已合併 ${duplicates} 筆重複學號。` : "") +
        (skipped ? `略過 ${skipped} 筆非${label}資料。` : "");
      const note = waiting ? "候補順位依工作表由上到下排列。" :
        ids.length===eligibleApplicants(round.id).size ? "本期所有有效申請者都會中選，請確認是否正確。" : "";
      const accepted = ids.length
        ? await confirmAction(`匯入${label}名單`, "確認匯入", `${summary}${note}只替換${label}名單，保留${other}名單。匯入後自動儲存草稿，不會公布或寄信。`)
        : await confirmAction("清空候補名單", "確認清空", "檔案只有標題列。要清空本期候補並自動儲存嗎？中選名單會保留。", true);
      if (!accepted) return;
      if (!active()) return toast("名單或學期已變更，請重新匯入。");
      msg.textContent = "正在儲存草稿…";
      if (await onImport(ids)) toast(`已匯入${label} ${ids.length} 人並儲存草稿`);
      else msg.textContent = "";
    } catch (error) {
      msg.textContent = `${error.message} 原名單未變更。`;
    } finally {
      actions.forEach(el => el.disabled = false);
    }
  };
}

function setupSemesterTools(box, current, startRound) {
  if (!current) return;
  const head = box.querySelector(".staff-panel-head");
  const status = head.querySelector(".event-status");
  const title = head.querySelector("h2");
  const label = title.textContent;
  head.insertAdjacentHTML("beforeend", `<select class="term-filter" aria-label="篩選社員申請學期" data-term>
    ${staffRounds().map(r=>`<option value="${esc(r.id)}">${esc(r.semester)} · ${esc(membershipDate(r.openAt?.slice(0,10), true))}${r.id===current.id?"（本期）":""}</option>`).join("")}
    <option value="">＋ 開新一輪申請</option></select>`);
  const select = head.querySelector("[data-term]");
  let active = select.value = current.id;
  const live = box.querySelector("[data-current-round]");
  const history = box.querySelector("[data-history]");
  let sheets = {};
  select.onchange = () => {
    const id = select.value;
    if (!id) {
      select.value = active;
      return startRound();
    }
    active = id;
    const past = id !== current.id;
    live.hidden = past;
    status.hidden = past;
    history.hidden = !past;
    title.textContent = label;
    box.querySelector("[data-member-limit]").hidden = past;
    history.replaceChildren();
    sheets = {};
    if (!past) return;
    const round = staffRounds().find(item => item.id === id);
    if (!round) return;
    title.textContent = round.semester+" 學期（歷屆）";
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
    history.innerHTML = `<p class="form-hint">申請期間 ${applicationPeriodHTML(round)} · 僅供查閱，資料依當期申請紀錄顯示。</p>
      ${table("pastMembers","會員資料表","當期沒有已記錄的社員身分，請查看申請名單。")}
      ${table("pastApps","申請名單","這個學期沒有申請紀錄。")}`;
    for(const [key,sheet] of Object.entries(sheets)) gridTools(history,key,sheet.cols,sheet.rows,null);
  };
  styleTermMenu(select,"切換學期");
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
