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
const isOverdue = (r, u) => !!r.feeDue && today() > r.feeDue && (u.feeStatus || "unpaid") === "unpaid";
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
    ${editableTable("applications", appCols(r, decOf), apps, { noDelete: !!r.published, empty: "還沒有人申請" })}`;
  const publish = r.published
    ? `<p>✅ 已於 ${time(r.publishedAt)} 公布。申請者可以在這一頁看到自己的結果。</p>`
    : `<div class="sub-panel"><h4>學期社員中選名單</h4><textarea aria-label="學期社員中選名單" id="dec-member" rows="6" placeholder="從試算表貼上，每行一人，只要有學號就可以">${esc(decisions.filter(d => d.decision === "member").map(d => d.sid).join("\n"))}</textarea></div>
    <div class="admin-toolbar"><button class="btn-sm dark" data-save-decisions type="button">儲存名單</button>
      <span class="form-hint" id="decision-count" aria-live="polite"></span></div>
    <p class="form-hint">只需貼上中選學號。其餘有效申請者自動列入候補，最終名單公布時仍未遞補者成為單堂社員。</p>
    ${unknown.length ? `<p class="form-hint" style="color:var(--caramel-dark)">⚠️ 名單裡有 ${unknown.length} 個學號沒有申請紀錄：${unknown.map(d => esc(d.sid)).join("、")}</p>` : ""}
    <p class="form-hint" id="publish-msg" role="status" style="color:var(--caramel-dark)"></p>
    <p class="form-hint">公布後進入社費對帳；身分組要到對帳結束、儲存最終名單時才更新。直接按「公布結果」也會先儲存名單。</p>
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
  setupSemesterTools(box,r);
  const apps = () => Store.all("applications").filter(a => a.roundId === (r && r.id));
  const decOf = sid => (Store.all("decisions").find(d => d.roundId === r.id && d.sid.toUpperCase() === String(sid).toUpperCase()) || {}).decision;
  const winnerInput = box.querySelector("#dec-member");
  function refreshCandidates() {
    const eligible = eligibleApplicants(r.id);
    const selected = new Set(), bad = [], duplicates = [];
    winnerInput.value.split(/\r?\n/).forEach((line, index) => {
      if (!line.trim()) return;
      const tokens = line.normalize("NFKC").toUpperCase().match(/(?<![A-Z0-9])[A-Z]\d{9}(?![A-Z0-9])/g) || [];
      if (tokens.length !== 1 || !eligible.has(tokens[0])) bad.push(index + 1);
      else if (selected.has(tokens[0])) duplicates.push(index + 1);
      else selected.add(tokens[0]);
    });
    const m = [...selected], sg = [...eligible].filter(sid => !selected.has(sid));
    const old = new Set(Store.all("decisions").filter(d => d.roundId === r.id && d.decision === "member").map(d => upper(d.sid)));
    const added = m.filter(sid => !old.has(sid)).length;
    const removed = old.size - m.length + added;
    box.querySelector("#decision-count").textContent = `中選 ${m.length} 人、候補 ${sg.length} 人（新增 ${added}、移出 ${removed}）` +
      (bad.length ? `，無效 ${bad.length} 行：第 ${bad.join("、")} 行` : "") +
      (duplicates.length ? `，重複 ${duplicates.length} 行已合併：第 ${duplicates.join("、")} 行` : "");
    return {m,sg,bad};
  }
  if (winnerInput) {
    winnerInput.addEventListener("input", () => {
      refreshCandidates();
      const pub = box.querySelector("[data-publish]");
      if (pub) { pub.dataset.sure = ""; pub.textContent = "公布結果"; }
      box.querySelector("#publish-msg").textContent = "";
    });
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
      if (r && !r.finalized && !confirm("本期尚未定案。開新學期後本期將僅供查閱，確定繼續？")) return;
      if (winnerInput?.dataset.dirty) return toast("請先儲存名單");
      return openEditor({ title: "開新一輪申請", saveLabel: "建立", fields: ROUND_FIELDS,
        value: { semester: "", semesterFee: r ? r.semesterFee : 2000, intro: r ? r.intro : "", questions: (r && r.questions || []).join("\n"), nextOpen: "" },
        onSave: v => {
          Store.setSetting("apply", { ...v, id: `round-${Date.now().toString(36)}`, published: false, questions: v.questions.split("\n").map(x => x.trim()).filter(Boolean) });
          if (!storageOk()) return false;
          Store.flush().then(ok => {
            if (!ok) return;
            toast("已建立新學期，歷屆名單可由學期管理查閱");
            rerender();
          });
        } });
    }
    const saveLists = async (m, sg, publish) => {
      if (Store.live) {
        const previous = Store.all("decisions").filter(d => d.roundId === r.id && d.decision === "member").map(d => upper(d.sid));
        return Api.saveDecisions(r.id, m, previous, publish);
      }
      const d = Store.all("decisions");
      const previous = d.slice();
      for (let i = d.length - 1; i >= 0; i--) if (d[i].roundId === r.id) d.splice(i, 1);
      m.forEach(sid => d.push({ id: `d-${r.id}-${sid}`, roundId: r.id, sid, decision: "member" }));
      sg.forEach(sid => d.push({ id: `d-${r.id}-${sid}`, roundId: r.id, sid, decision: "single" }));
      const result = !Store.save() ? {ok:false} : publish ? await Api.staffPublish(r.id) : {ok:true};
      if (!result.ok) {
        d.splice(0, d.length, ...previous);
        Store.save();
      }
      return result;
    };
    const commit = async (m, sg, publish) => {
      const controls = box.querySelectorAll("#dec-member,[data-save-decisions],[data-publish]");
      controls.forEach(el => el.disabled = true);
      try {
        const result = await saveLists(m, sg, publish);
        if (result.ok) return result;
        box.querySelector("#publish-msg").textContent = ({
          changed:"其他幹部已修改名單，請先複製目前內容並重新整理。",
          still_open:"申請尚未截止，不能公布", already_published:"已公布，請重新整理。",
          not_applied:"申請資料已變動，請重新核對學號。"
        })[result.code] || "無法確認儲存結果，請保留內容並重新核對。";
      } catch { box.querySelector("#publish-msg").textContent = "連線中斷，請先保留名單並確認儲存結果。"; }
      finally { controls.forEach(el => el.disabled = false); }
    };
    const badText = bad => `第 ${bad.join("、")} 行格式錯誤或學號不在有效申請名單內。每行請填一個學號，名單尚未儲存。`;
    if (t.closest("[data-save-decisions]")) {
      const { m, sg, bad } = refreshCandidates();
      if (bad.length) { box.querySelector("#publish-msg").textContent = badText(bad); return; }
      if (!m.length && !confirm("確定清空草稿並將全部有效申請者列為候補？")) return;
      if (!await commit(m, sg, false)) return;
      toast(`已儲存：學期社員 ${m.length} 人、候補 ${sg.length} 人（還沒公布）`);
      rerender();
      return;
    }
    const pub = t.closest("[data-publish]");
    if (pub) {
      if (r.semesterFee && !bankReady()) return toast("請先完成收款設定再公布");
      const { m, sg, bad } = refreshCandidates();
      const msg = box.querySelector("#publish-msg");
      const problem = !m.length ? "學期社員名單是空的，不能公布" : bad.length ? `${badText(bad)}。修正後才能公布` : "";
      msg.textContent = problem;
      if (problem) { pub.dataset.sure = ""; pub.textContent = "公布結果"; return; }
      const sure = `${m.join()}|${sg.join()}`;   // 名單改過就要重新確認
      if (pub.dataset.sure !== sure) { pub.dataset.sure = sure; pub.textContent = `確定公布？只通知學期社員 ${m.length} 人，候補 ${sg.length} 人暫不寄信`; return; }
      const res = await commit(m, sg, true);
      if (!res) return;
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

function setupSemesterTools(box, current) {
  const rounds = staffRounds();
  box.insertAdjacentHTML("afterbegin", `<div class="staff-panel semester-tools">
    <div class="staff-panel-head"><h3>學期管理</h3></div>
    <label>查閱學期<select data-term>
      ${rounds.map(r=>`<option value="${esc(r.id)}">${esc(r.semester)} · ${esc(r.openAt.slice(0,10))}${r.id===current?.id?"（本期）":""}</option>`).join("")}
      <option value="">未分類活動</option></select></label>
    <div data-history></div>
    <details class="stage-more" data-ops><summary>寄信設定與資源回收筒</summary><div></div></details></div>`);
  const tools = box.querySelector(".semester-tools"), select = tools.querySelector("[data-term]");
  const panel = tools.querySelector("[data-history]"), settings = tools.querySelector("[data-ops]");
  loadOperations(settings.querySelector("div"),true);
  settings.ontoggle = () => {
    const section = settings.querySelector("div");
    if (settings.open && !section.querySelector("[data-recipient]")) loadOperations(section,true);
  };
  let events;
  const draw = async () => {
    const id = select.value, history = current && current.id !== id;
    for (const child of box.children) if (child!==tools) child.hidden = !!history;
    const apps = id ? Store.all("applications").filter(x=>x.roundId===id) : [];
    const decisions = new Map(Store.all("decisions").filter(x=>x.roundId===id).map(x=>[upper(x.sid),x.decision]));
    const result = a => a.result || decisions.get(upper(a.sid));
    const names = {member:"學期社員",single:"單堂社員",none:"未錄取"};
    panel.innerHTML = `${history ? '<p class="form-hint">僅供查閱。切回本期即可繼續管理，社員身分不會變動。</p>' : ""}
      ${id ? `<details class="stage-more"><summary>申請紀錄（${apps.length}）</summary>
      ${apps.map(a=>`<p>${esc(a.name)} · ${esc(a.sid)} · ${esc(a.result ? names[a.result] || "未定" : result(a)==="member" ? "中選" : result(a)==="single" ? "候補" : "未定")}</p>`).join("")}</details>` : ""}
      <div data-sessions>讀取活動中…</div>`;
    const list = panel.querySelector("[data-sessions]");
    try {
      events ||= Store.live ? await Api.termEvents() : allClasses();
      const items = events.filter(x=>(x.roundId || "")===id);
      list.innerHTML = `<details class="stage-more" ${history?"open":""}><summary>社課與活動（${items.length}）</summary>
        ${items.map(x=>`<p><a href="event-detail.html?id=${encodeURIComponent(x.id)}">${esc(x.title)}${x.archived?" · 已封存":""} →</a></p>`).join("")}</details>`;
    } catch { list.textContent="活動讀取失敗，請重新整理"; }
  };
  select.onchange = draw;
  draw();
}
