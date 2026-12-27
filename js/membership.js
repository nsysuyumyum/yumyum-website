/* =========================================================
   成為社員（membership.html）
   一般人：社員制度與權益、申請學期社員、看自己的結果、學期社員繳費（填末五碼）
   幹部：編輯／開新一輪申請、匯出申請名單、匯回學期社員名單並自動列出候補、公布結果、社費對帳與手動遞補、定案最終名單
   ========================================================= */

const FEE_STATUS = { unpaid: ["待繳費", "soon"], reviewing: ["已匯款・待對帳", "soon"], paid: ["已繳清", "open"] };
const RESULT_LABEL = { member: "學期社員", single: "單堂社員", none: "未錄取" };
const roundPeriod = r => `${fmtDate(r.openAt)} – ${fmtDate(r.closeAt)}`;

function membershipStatusHTML(r, user, app) {
  const st = roundState(r);
  const next = r && r.nextOpen ? esc(r.nextOpen) : "請留意公告與 IG";

  if (st === "none" || st === "before") {
    return `<div class="apply-status">
      <span class="event-status closed">非申請期間</span>
      <h2>目前不是學期社員申請期間</h2>
      <p><b>下次申請開放：</b>${next}</p>
      ${st === "before" ? `<div class="countdown" data-target="${r.openAt}"><span>距離開放還有</span><b class="cd-time">--:--:--</b></div>` : ""}
      <p class="form-hint" style="margin-top:10px">${siteCopy("member","before")}</p>
    </div>`;
  }

  if (st === "open") {
    const head = `<span class="event-status open">申請中</span><h2>${esc(r.semester)} 學期社員申請</h2>
      <p>申請期間：<b>${roundPeriod(r)}</b>　結果公布：<b>${fmtDate(r.publishAt) || "截止後公布"}</b>　學期社費：<b>NT$${r.semesterFee}</b></p>
      ${r.intro ? `<div class="article-body" style="margin-top:12px">${paras(r.intro)}</div>` : ""}
      <p class="form-hint" style="margin-top:8px">${siteCopy("member","pending")}</p>`;
    if (!user) return `<div class="apply-status">${head}<p style="margin-top:16px"><a class="btn" href="${loginLink()}">用 Google 登入後申請 →</a></p></div>`;
    if (user.savedRole === "staff") return `<div class="apply-status">${head}<p style="margin-top:12px" class="form-hint">你是幹部，不需要申請。</p></div>`;
    if (app) return `<div class="apply-status">${head}<div class="notice-box" style="margin:16px 0 0;text-align:left"><h3>✅ ${siteCopy("member","receipt")}，請等候結果。</h3><p>送出時間 ${new Date(app.created_at).toLocaleString("zh-TW", { timeZone: "Asia/Taipei", year: "numeric", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}。結果會在 ${fmtDate(r.publishAt) || "截止後"} 公布在這裡。${siteCopy("member","results")}</p></div></div>`;
    return `<div class="apply-status">${head}
      <form id="apply-form" class="reg-form" style="margin-top:18px">
        <div class="form-row two">
          <div><label for="a-name">姓名</label><input id="a-name" value="${esc(user.name)}" readonly></div>
          <div><label for="a-sid">學號</label><input id="a-sid" value="${esc(user.sid)}" readonly></div>
        </div>
        <div class="form-row two">
          <div><label for="a-dept">系級</label><input id="a-dept" value="${esc(user.dept || "")}" readonly></div>
          <div><label for="a-phone">手機（選填）</label><input maxlength="30" autocomplete="tel" id="a-phone" name="phone" type="tel" placeholder="09xx-xxx-xxx"></div>
        </div>
        <p class="form-hint" style="margin:-8px 0 14px">姓名、學號、系級來自你的帳號資料；Email：${esc(user.email)}</p>
        ${(r.questions || []).map((q, i) => `<div class="form-row"><label for="q${i}">${esc(q)}</label><textarea id="q${i}" name="q${i}" rows="2"></textarea></div>`).join("")}
        <div class="form-row"><div class="checks"><label><input type="checkbox" required>我已閱讀並同意 <a href="faq.html#privacy" style="text-decoration:underline">隱私權政策</a></label></div></div>
        <button class="btn" type="submit" id="apply-submit" style="width:100%;justify-content:center">送出申請 →</button>
        <div class="reg-msg" id="apply-msg" role="status" aria-live="polite"></div>
      </form></div>`;
  }

  if (st === "closed") {
    return `<div class="apply-status"><span class="event-status soon">已截止・待公布</span><h2>${esc(r.semester)} 學期社員申請已截止</h2>
      <p>結果將於 <b>${fmtDate(r.publishAt) || "近期"}</b> 公布在這裡。${siteCopy("member","results")}</p>
      ${app ? `<p style="margin-top:8px">✅ ${siteCopy("member","receipt")}，請等候結果。</p>` : ""}
      <p class="form-hint" style="margin-top:8px">${siteCopy("member","pending")}</p></div>`;
  }

  // published
  const pendingFinal = isReconciling(r);
  const due = r.feeDue ? `<p>繳費期限：<b>${fmtDate(r.feeDue)}</b>，${siteCopy("member","overdue")}</p>` : "";
  if (!app) {
    return `<div class="apply-status"><span class="event-status closed">非申請期間</span><h2>${esc(r.semester)} 學期社員申請已結束</h2>
      <p>結果已經公布。<b>下次申請開放：</b>${next}</p></div>`;
  }
  const res = app.result || "none";
  if (res === "member") {
    const fs = user.feeStatus || "unpaid";
    return `<div class="apply-status result-member"><span class="event-status open">申請結果</span>
      <h2>🎉 恭喜！你${pendingFinal ? "中選" : "是"} ${esc(r.semester)} 學期的學期社員</h2>
      ${pendingFinal ? `<p class="form-hint">${siteCopy("member","chosen")}</p>${due}` : ""}
      <p>學期社費：<span class="event-status ${FEE_STATUS[fs][1]}">${FEE_STATUS[fs][0]}</span></p>
      ${fs === "unpaid" && !bankReady() ? bankNotice() : fs === "unpaid" ? `
        <div class="recipe-note" style="margin-top:12px"><strong>繳費方式</strong>（NT$${r.semesterFee}）<br>${bankDetails(BANK.memo)}</div>
        <form id="fee-form" class="reg-form" style="margin-top:14px">
          <div class="form-row"><label for="fee-last5">匯款帳號末五碼<span class="req">*</span></label>
            <input id="fee-last5" name="last5" inputmode="numeric" pattern="[0-9]{5}" maxlength="5" required placeholder="5 位數字，例如 12345" title="5 位阿拉伯數字" autocomplete="off">
            <span class="form-hint">只能填 5 位阿拉伯數字；請在匯款完成後再送出，幹部會用末五碼對帳</span></div>
          ${transferTimeField("fee-transfer")}
          <button class="btn" type="submit" id="fee-submit" style="width:100%;justify-content:center">我已匯款，送出 →</button>
          <div class="reg-msg" id="fee-msg" role="status" aria-live="polite"></div>
        </form>`
      : fs === "reviewing" ? `<p style="margin-top:10px">已送出匯款資料（末五碼 <b>${esc(user.feeLast5)}</b>${user.feeTransferAt ? `、匯款時間 <b>${fmtTransfer(user.feeTransferAt)}</b>` : ""}），請等待幹部對帳，並在此查看結果。</p>`
      : `<p style="margin-top:10px">學期社費已繳清，${pendingFinal ? "等最終名單公布就生效。" : "社課在學期社員報名期間選場次就好！"}</p>`}
      <div style="margin-top:14px">${benefitsHTML("member")}</div></div>`;
  }
  if (res === "single" && pendingFinal) {
    return `<div class="apply-status"><span class="event-status soon">${app.demoted ? "未完成繳費" : "等待候補中"}</span>
      <h2>${app.demoted ? "你已移出這次的中選名單" : "你目前在候補名單"}</h2>
      <p>${app.demoted ? "超過期限沒有完成繳費。" : siteCopy("member","waiting")}最終名單公布後${app.demoted ? "" : "，沒有遞補到就"}成為單堂社員。</p>
      <p class="form-hint" style="margin-top:8px">${siteCopy("member","pending")}</p></div>`;
  }
  if (res === "single") {
    return `<div class="apply-status"><span class="event-status open">申請結果</span>
      <h2>你是 ${esc(r.semester)} 學期的單堂社員</h2>
      <p>${siteCopy("member","singleResult")}</p>
      <div style="margin-top:14px">${benefitsHTML("single")}</div></div>`;
  }
  return `<div class="apply-status"><span class="event-status closed">申請結果</span>
    <h2>很可惜，這次沒有錄取</h2>
    <p>${siteCopy("member","notChosen")}<b>下次申請開放：</b>${next}</p></div>`;
}

function membershipSystemHTML() {
  return `
    <h2 class="sub-h" id="system" style="margin-top:0">${siteCopy("member","title")}</h2>
    <ul class="membership-rules">${SiteContent.text("member","system").split("\n").map(line => {
      const colon = line.indexOf("：");
      return colon > 0
        ? `<li><strong>${esc(line.slice(0,colon))}</strong>${esc(line.slice(colon))}</li>`
        : `<li>${esc(line)}</li>`;
    }).join("")}</ul>
    ${benefitsHTML()}`;
}

/* ---------- 幹部區 ---------- */
const ROUND_FIELDS = [
  { key: "semester", label: "學期", required: true },
  { key: "openAt", label: "開放申請", type: "datetime-local", required: true, hint: "開放後到最終名單定案前，幹部以外的人身分都暫時是非社員" },
  { key: "closeAt", label: "申請截止", type: "datetime-local", required: true },
  { key: "publishAt", label: "預計公布結果", type: "datetime-local" },
  { key: "semesterFee", label: "學期社費", type: "number" },
  { key: "feeDue", label: "社費繳費期限", type: "date", hint: "超過期限只會標示「已逾期」，要不要改成單堂社員由幹部手動決定" },
  { key: "intro", label: "申請頁說明", type: "textarea", rows: 4 },
  { key: "questions", label: "申請表問題", type: "textarea", rows: 4, hint: "每行一題；姓名、學號、系級、Email、手機會自動帶入，不用寫" },
  { key: "nextOpen", label: "非申請期間顯示的「下次申請開放」", hint: "例如：115-2 學期：2027/2/16（二）中午 12:00 開放申請" },
];
// 學號：1 個英文字母＋9 位數字（例：B124020000），從貼上的每一行裡找出來
const findSidToken = line => (String(line).match(/[A-Za-z]\d{9}(?!\d)/) || [])[0];

const upper = v => String(v || "").toUpperCase();
const userBySid = sid => Store.all("users").find(u => upper(u.sid) === upper(sid));
// 本輪名單對應到的帳號：chosen 中選、waiting 候補（含被移出的）
function roundLists(r) {
  const rows = Store.all("decisions").filter(d => d.roundId === r.id).map(d => ({ d, u: userBySid(d.sid) })).filter(x => x.u && x.u.role !== "staff");
  const order = { reviewing: 0, unpaid: 1, paid: 2 };
  return {
    chosen: rows.filter(x => x.d.decision === "member").map(x => ({ ...x.u, promoted: x.d.promoted, offerRequested: x.d.offerRequested })).sort((a, b) => order[a.feeStatus || "unpaid"] - order[b.feeStatus || "unpaid"]),
    waiting: rows.filter(x => x.d.decision === "single").map(x => ({ ...x.u, demoted: !!x.d.demoted })),
  };
}
const isOverdue = (r, u) => !!r.feeDue && TODAY > r.feeDue && (u.feeStatus || "unpaid") === "unpaid";
const FINAL_COLS = ["name", "sid", "dept", "email"].map((key, i) => ({ key, label: ["姓名", "學號", "系級", "Email"][i], type: "view" }));
const WAIT_COLS = [
  { key: "name", label: "姓名", type: "view" }, { key: "sid", label: "學號", type: "view" }, { key: "dept", label: "系級", type: "view" },
  { key: "_state", label: "狀態", type: "view", text: u => u.demoted ? "未繳費移出" : "等待候補中" },
];

function reconcileHTML(r) {
  const { chosen, waiting } = roundLists(r);
  const paid = chosen.filter(u => u.feeStatus === "paid").length;
  const left = chosen.length - paid;
  const chosenCols = [...feeCols(),
    { key: "_offer", label: "遞補繳費通知", html: u => {
      if (!u.promoted) return "—";
      return u.offerRequested ? "已排入寄送" : "未排入，請核對申請資料";
    } },
    { key: "_act", label: "", html: u => u.feeStatus === "paid" ? "" : `${isOverdue(r, u) ? `<span class="event-status closed">已逾期</span> ` : ""}<button class="btn-sm" data-demote="${esc(upper(u.sid))}" type="button">改為單堂社員</button>` }];
  const waitCols = [...WAIT_COLS, { key: "_act", label: "", html: u => `<button class="btn-sm" data-promote="${esc(upper(u.sid))}" type="button">遞補</button>` }];
  return `<p>繳費期限：<b>${r.feeDue ? fmtDate(r.feeDue) : "還沒設定"}</b>　<button class="btn-sm" data-edit-round type="button">✎ 編輯申請設定</button></p>
    <p class="form-hint">請先確認繳費期限。按下遞補並確認後，系統會自動寄出繳費通知。完成對帳並定案後，才會通知單堂社員。</p>
    <div class="admin-toolbar"><b>中選名單（${chosen.length} 人，已繳清 ${paid}）</b><span class="spacer"></span>${exportButtons("fees")}</div>
    ${editableTable("users", chosenCols, chosen, { noDelete: true, empty: "中選名單是空的，請從候補名單遞補", rowClass: u => u.feeStatus === "reviewing" ? "review" : "" })}
    <div class="admin-toolbar"><b>等待候補中（${waiting.length} 人）</b><span class="spacer"></span>${exportButtons("waiting")}</div>
    ${editableTable("waiting", waitCols, waiting, { noDelete: true, empty: "沒有候補的人" })}
    <div class="admin-toolbar"><button class="btn-sm caramel" data-finalize type="button" ${left || !chosen.length ? "disabled" : ""}>完成對帳，定案並通知單堂社員（${chosen.length} 人）</button>
      <span class="form-hint">${!chosen.length ? "中選名單沒有人，不能結束" : left ? `還有 ${left} 人未繳清：請對帳，或改為單堂社員` : "候補中的人會在這時成為單堂社員"}</span></div>`;
}

function membershipStaffHTML(r) {
  const st = roundState(r);
  const apps = Store.all("applications").filter(a => a.roundId === (r && r.id));
  const decisions = Store.all("decisions").filter(d => d.roundId === (r && r.id));
  const decOf = sid => (decisions.find(d => upper(d.sid) === upper(sid)) || {}).decision;
  const unknown = decisions.filter(d => !apps.some(a => upper(a.sid) === upper(d.sid)));
  // 目前階段：0 開放設定、1 收申請、2 公布名單、3 社費對帳、4 完成
  const stage = r.published ? (r.finalized ? 4 : 3) : st === "open" ? 1 : st === "closed" ? 2 : 0;
  const stateLabel = stage === 3 ? "社費對帳中" : { none: "沒有申請", before: "還沒開放", open: "申請中", closed: "已截止・待公布", published: "已定案" }[st];
  const steps = ["開放設定", "收申請", "公布名單", "社費對帳", "完成"];
  const time = t => new Date(t || Date.now()).toLocaleString("zh-TW", { timeZone: "Asia/Taipei", year: "numeric", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

  const setup = `<p>申請 ${roundPeriod(r)}・公布 ${fmtDate(r.publishAt) || "未定"}・學期社費 NT$${r.semesterFee}</p>
    <div class="admin-toolbar"><button class="btn-sm" data-edit-round type="button">✎ 編輯申請設定</button></div>`;
  const applicants = `<div class="admin-toolbar"><span class="form-hint">截止後匯出名單去抽選</span><span class="spacer"></span>${exportButtons("apps")}</div>
    ${editableTable("applications", appCols(r, decOf), apps, { noDelete: false, empty: "還沒有人申請" })}`;
  const publish = r.published
    ? `<p>✅ 已於 ${time(r.publishedAt)} 公布。申請者可以在這一頁看到自己的結果。</p>`
    : `<div class="two-col">
      <div class="sub-panel"><h4>學期社員中選名單</h4><textarea aria-label="學期社員中選名單" id="dec-member" rows="6" placeholder="從試算表貼上，每行一人，只要有學號就可以">${esc(decisions.filter(d => d.decision === "member").map(d => d.sid).join("\n"))}</textarea></div>
      <div class="sub-panel"><h4>自動候補名單</h4><textarea aria-label="自動候補名單" id="dec-single" rows="6" readonly></textarea></div>
    </div>
    <div class="admin-toolbar"><button class="btn-sm dark" data-save-decisions type="button">儲存名單</button>
      <span class="form-hint" id="decision-count" aria-live="polite"></span></div>
    <p class="form-hint">只需貼上中選學號。其餘有效申請者自動列入候補，最終名單公布時仍未遞補者成為單堂社員。</p>
    ${unknown.length ? `<p class="form-hint" style="color:var(--caramel-dark)">⚠️ 名單裡有 ${unknown.length} 個學號沒有申請紀錄：${unknown.map(d => esc(d.sid)).join("、")}</p>` : ""}
    <p class="form-hint" id="publish-msg" role="status" style="color:var(--caramel-dark)"></p>
    <p class="form-hint">公布後進入社費對帳；身分組要到對帳結束、儲存最終名單時才更新。直接按公布也會先儲存上面兩份名單。</p>
    <button class="btn-sm caramel" data-publish type="button">公布結果</button>`;
  const newRound = `<div class="admin-toolbar"><button class="btn-sm caramel" data-new-round type="button">＋ 開新一輪申請</button></div>`;
  const finals = r.finalMembers || [];

  const blocks = [
    { title: "開放設定", done: `開放時間已設定（${roundPeriod(r)}）`, body: setup },
    { title: `申請名單（${apps.length} 人）`, done: `申請已截止，共 ${apps.length} 份`, body: applicants },
    { title: "匯回抽選結果並公布", done: "名單已公布", body: publish },
    { title: "社費對帳", done: "社費對帳完成", body: stage === 3 ? reconcileHTML(r) : "" },
    { title: `本學期最終學期社員名單（${finals.length} 人）`, done: "", body: `<div class="admin-toolbar"><span class="form-hint">${r.finalizedAt ? `${time(r.finalizedAt)} 定案` : ""}</span><span class="spacer"></span>${exportButtons("final")}</div>
      ${editableTable("final", FINAL_COLS, finals, { noDelete: true, empty: "沒有資料" })}${newRound}` },
  ];
  // 對帳明細在定案後不再保留（最終名單就是結果）
  const past = blocks.slice(0, stage).map((x, i) => x.body ? `<details class="stage-more" data-stage="${i}"><summary>✓ ${esc(x.done)}</summary>${x.body}</details>` : "").join("");

  return `<div class="staff-panel">
    <div class="staff-panel-head"><span class="staff-tag">✎ 幹部編輯</span><h3>${esc(r.semester)} 學期社員申請</h3><span class="spacer"></span>
      <span class="event-status ${st === "open" ? "open" : "soon"}">${stateLabel}</span></div>
    <div class="stage-steps">${steps.map((n, i) => `<span class="${i === stage ? "now" : ""}">${i < stage ? "✓ " : ""}${n}</span>`).join("")}</div>
    <h4 class="staff-h">${esc(blocks[stage].title)}</h4>
    ${blocks[stage].body}
    ${past}
    ${stage >= 3 ? "" : `<details class="stage-more" data-stage="more"><summary>其他設定</summary>${newRound}</details>`}
  </div>`;
}

function appCols(r, decOf) {
  const qs = (r && r.questions) || [];
  return [
    { key: "createdAt", label: "申請時間", type: "view", text: a => new Date(a.createdAt).toLocaleString("zh-TW", { timeZone: "Asia/Taipei", year: "numeric", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }) },
    { key: "name", label: "姓名", type: "view" }, { key: "sid", label: "學號", type: "view" }, { key: "dept", label: "系級", type: "view" },
    { key: "email", label: "Email", type: "view" }, { key: "phone", label: "手機", type: "view" },
    ...qs.map((q, i) => ({ key: `q${i}`, label: q.length > 8 ? q.slice(0, 8) + "…" : q, type: "view", multiline: true, text: a => (a.answers || {})[`q${i}`] || "" })),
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

function bindMembershipStaff(box, r, rerender) {
  const apps = () => Store.all("applications").filter(a => a.roundId === (r && r.id));
  const decOf = sid => (Store.all("decisions").find(d => d.roundId === r.id && d.sid.toUpperCase() === String(sid).toUpperCase()) || {}).decision;
  const winnerInput = box.querySelector("#dec-member");
  function refreshCandidates() {
    const m = [...new Set(winnerInput.value.split(/\r?\n/).map(findSidToken).filter(Boolean).map(upper))];
    const selected = new Set(m);
    const eligible = eligibleApplicants(r.id);
    const sg = [...eligible].filter(sid => !selected.has(sid));
    const bad = m.filter(sid => !eligible.has(sid));
    box.querySelector("#dec-single").value = sg.join("\n");
    box.querySelector("#decision-count").textContent = `中選 ${m.length-bad.length} 人、候補 ${sg.length} 人` + (bad.length ? `，另有 ${bad.length} 個無效學號` : "");
    return {m,sg,bad};
  }
  if (winnerInput) {
    winnerInput.addEventListener("input", refreshCandidates);
    refreshCandidates();
  }
  bindTables(box, {
    onEdit: (t, id, k, v) => { if (t === "users" && k === "feeStatus") { Store.update("users", id, { feeStatus: v, feePaid: v === "paid" }); return false; } return true; },
    after: () => rerender(),
  });
  box.addEventListener("click", async e => {
    const t = e.target;
    const cp = t.closest("[data-copy]"), ex = t.closest("[data-export]");
    if (cp || ex) {
      const which = (cp || ex).dataset.copy || (cp || ex).dataset.export;
      const now = currentRound();
      const [cols, rows, name] = which === "apps" ? [appCols(r, decOf), apps(), `學期社員申請_${r.semester}`]
        : which === "waiting" ? [WAIT_COLS, roundLists(now).waiting, `候補名單_${r.semester}`]
        : which === "final" ? [FINAL_COLS, now.finalMembers || [], `學期社員名單_${r.semester}`]
        : [feeCols(), roundLists(now).chosen, `學期社費_${r.semester}`];
      return cp ? copySheet(cols, rows) : downloadSheet(name, cols, rows);
    }
    if (t.closest("[data-edit-round]")) {
      return openEditor({ title: "編輯申請設定", fields: ROUND_FIELDS, value: { ...r, questions: (r.questions || []).join("\n") },
        onSave: v => { Store.setSetting("apply", { ...r, ...v, questions: v.questions.split("\n").map(x => x.trim()).filter(Boolean) }); if (!storageOk()) return false; rerender(); } });
    }
    if (t.closest("[data-new-round]")) {
      return openEditor({ title: "開新一輪申請", saveLabel: "建立", fields: ROUND_FIELDS,
        value: { semester: "", semesterFee: r ? r.semesterFee : 2000, intro: r ? r.intro : "", questions: (r && r.questions || []).join("\n"), nextOpen: "" },
        onSave: v => {
          Store.setSetting("apply", { ...v, id: `round-${Date.now().toString(36)}`, published: false, questions: v.questions.split("\n").map(x => x.trim()).filter(Boolean) });
          if (!storageOk()) return false;
          toast("已建立新一輪申請；舊的申請名單仍保留在資料庫");
          rerender();
        } });
    }
    const saveLists = () => {
      const {m,sg,bad} = refreshCandidates();
      if (bad.length) return { m, sg, bad };
      const d = Store.all("decisions");
      for (let i = d.length - 1; i >= 0; i--) if (d[i].roundId === r.id) d.splice(i, 1);
      m.forEach(sid => d.push({ id: `d-${r.id}-${sid}`, roundId: r.id, sid, decision: "member" }));
      sg.forEach(sid => d.push({ id: `d-${r.id}-${sid}`, roundId: r.id, sid, decision: "single" }));
      Store.save();
      return { m, sg, bad };
    };
    const badText = bad => `⚠️ 下列學號未申請本輪、帳號不符或為幹部，名單未儲存：${bad.join("、")}`;
    if (t.closest("[data-save-decisions]")) {
      const { m, sg, bad } = saveLists();
      if (bad.length) { box.querySelector("#publish-msg").textContent = badText(bad); return; }
      if (!await Store.flush()) { toast("儲存失敗，請重新確認名單"); return; }
      toast(`已儲存：學期社員 ${m.length} 人、候補 ${sg.length} 人（還沒公布）`);
      rerender();
      return;
    }
    const pub = t.closest("[data-publish]");
    if (pub) {
      if (r.semesterFee && !bankReady()) return toast("請先完成收款設定再公布");
      const { m, sg, bad } = saveLists();
      const msg = box.querySelector("#publish-msg");
      const problem = !m.length ? "學期社員名單是空的，不能公布" : bad.length ? `${badText(bad)}。修正後才能公布` : "";
      msg.textContent = problem;
      if (problem) { pub.dataset.sure = ""; pub.textContent = "公布結果"; return; }
      const sure = `${m.join()}|${sg.join()}`;   // 名單改過就要重新確認
      if (pub.dataset.sure !== sure) { pub.dataset.sure = sure; pub.textContent = `確定公布？只通知學期社員 ${m.length} 人，候補 ${sg.length} 人暫不寄信`; return; }
      pub.disabled = true;
      if (!await Store.flush()) { pub.disabled = false; msg.textContent = "名單未儲存，已停止公布"; return; }
      const res = await Api.staffPublish(r.id);
      if (!res.ok) { pub.disabled = false; msg.textContent = ({ still_open:"申請尚未截止，不能公布", not_applied:"名單中有人未申請本輪或帳號不符，請重新核對" })[res.code] || "公布失敗，請重新確認名單"; return; }
      toast(`已公布：中選 ${res.member} 人、候補 ${res.single} 人，接著對帳`);
      return rerender();
    }
    const move = t.closest("[data-demote],[data-promote]");
    if (move) {
      const down = move.hasAttribute("data-demote");
      if (!down && r.semesterFee && !bankReady()) return toast("請先完成收款設定再遞補");
      if (move.dataset.sure !== "1") { move.dataset.sure = "1"; move.textContent = down ? "確定移到候補？" : "確定遞補並寄送繳費通知？"; return; }
      move.disabled = true;
      const res = await Api.staffSetDecision(r.id, down ? move.dataset.demote : move.dataset.promote, down ? "single" : "member");
      toast(res.ok ? (down ? "已改為單堂社員（定案時生效）" : "已遞補，請查看中選名單的通知狀態") : res.code === "overdue" ? "請先更新已過期的繳費期限" : "沒有完成，請重新整理再試");
      return rerender();
    }
    const fin = t.closest("[data-finalize]");
    if (fin) {
      if (fin.dataset.sure !== "1") { fin.dataset.sure = "1"; fin.textContent = "確定定案並通知單堂社員？再按一次確認"; return; }
      fin.disabled = true;
      const res = await Api.staffFinalize(r.id);
      toast(res.ok ? `已儲存最終名單：學期社員 ${res.member} 人` : "還有人未繳清，不能定案");
      return rerender();
    }
  });
}

/* ---------- 頁面 ---------- */
PAGES.membership = async function () {
  const r = currentRound();
  const user = currentUser();
  const app = r && user ? await Api.myApplication(r.id) : null;   // 沒登入就沒有自己的申請，不用查
  $("#membership-status").innerHTML = membershipStatusHTML(r, user, app);
  $("#membership-system").innerHTML = membershipSystemHTML();

  const cd = $("#membership-status .countdown");
  if (cd) {
    const tick = () => {
      let left = Math.max(0, Math.floor((toDate(cd.dataset.target) - toDate(NOW())) / 1000));
      if (!left) { clearInterval(cd._t); return PAGES.membership(); }
      const d = Math.floor(left / 86400); left %= 86400;
      cd.querySelector(".cd-time").textContent = `${d ? `${d} 天 ` : ""}${String(Math.floor(left / 3600)).padStart(2, "0")}:${String(Math.floor(left % 3600 / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}`;
    };
    tick(); cd._t = setInterval(tick, 1000);
  }

  const form = $("#apply-form");
  const phoneError = "請輸入手機號碼，例如 0912-345-678 或 +886 912 345 678，也可留空。";
  if (form) form.phone.addEventListener("input", () => form.phone.setCustomValidity(""));
  if (form) form.addEventListener("submit", async e => {
    e.preventDefault();
    form.phone.setCustomValidity(validPhone(form.phone.value) ? "" : phoneError);
    if (!form.reportValidity()) return;
    const btn = $("#apply-submit");
    btn.disabled = true; btn.innerHTML = `<span class="spinner"></span> 送出中…`;
    const answers = {};
    (r.questions || []).forEach((q, i) => { answers[`q${i}`] = form[`q${i}`].value; });
    let res;
    try { res = await callWithRetry(() => Api.submitApplication(r.id, form.phone.value.trim(), answers)); }
    catch { btn.disabled = false; btn.textContent = "送出申請 →"; $("#apply-msg").textContent = "網路不穩，沒有送出，請再試一次"; return; }
    if (res.ok || res.code === "already_applied") return PAGES.membership();
    btn.disabled = false; btn.textContent = "送出申請 →";
    $("#apply-msg").innerHTML = `<b>${{ invalid_phone: phoneError, staff_no_signup: "幹部不需要申請社員", closed: "申請已截止", not_open: "還沒開放申請", profile_incomplete: "請先到 Profile 補上學號" }[res.code] || "送出失敗，請再試一次"}</b>`;
  });

  const fee = $("#fee-form");
  if (fee) fee.addEventListener("submit", async e => {
    e.preventDefault();
    if (!fee.reportValidity()) return;
    const btn = $("#fee-submit");
    btn.disabled = true; btn.innerHTML = `<span class="spinner"></span> 送出中…`;
    let res;
    try { res = await callWithRetry(() => Api.submitSemesterFee(fee.last5.value.trim(), readTransferTime(fee))); }
    catch { btn.disabled = false; btn.textContent = "我已匯款，送出 →"; $("#fee-msg").textContent = "網路不穩，沒有送出，請再試一次"; return; }
    if (res.ok) return PAGES.membership();
    btn.disabled = false; btn.textContent = "我已匯款，送出 →";
    $("#fee-msg").innerHTML = `<b>${REG_MSG[res.code] || "送出失敗，請再試一次"}</b>`;
  });

  const staffBox = $("#membership-staff");
  if (isStaff() && !r) {
    // 資料庫還沒有任何一輪申請（正式版剛開始時）：只顯示建立第一輪的按鈕
    const fresh = staffBox.cloneNode(false); staffBox.replaceWith(fresh);
    fresh.innerHTML = `<div class="staff-panel">
      <div class="staff-panel-head"><span class="staff-tag">✎ 幹部編輯</span><h3>學期社員申請</h3></div>
      <p class="form-hint">還沒有建立任何一輪申請。建立後可以設定開放／截止時間、學期社費、申請表問題，以及非申請期間顯示的「下次申請開放」。</p>
      <p style="margin-top:12px"><button class="btn-sm dark" data-new-round type="button">＋ 建立第一輪申請</button></p>
    </div>`;
    bindMembershipStaff(fresh, null, () => PAGES.membership());
  } else if (isStaff() && r) {
    const fresh = staffBox.cloneNode(false); staffBox.replaceWith(fresh);   // 重新綁定事件
    const rerender = () => PAGES.membership();
    const opened = [...staffBox.querySelectorAll("details[open]")].map(d => d.dataset.stage);   // 重畫後保持展開
    fresh.innerHTML = (r.semesterFee && !bankReady() ? bankNotice(true) : "") + membershipStaffHTML(r);
    opened.forEach(k => { const d = fresh.querySelector(`details[data-stage="${k}"]`); if (d) d.open = true; });
    bindMembershipStaff(fresh, r, rerender);
  }
};