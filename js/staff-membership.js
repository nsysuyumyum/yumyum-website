/* ---------- 幹部區 ---------- */
const ROUND_FIELDS = [
  { key: "semester", label: "學期", required: true },
  { key: "openAt", label: "開放申請", type: "datetime-local", required: true, hint: "開放後到最終名單定案前，幹部以外的人身分都暫時是非社員" },
  { key: "closeAt", label: "申請截止", type: "datetime-local", required: true },
  { key: "publishAt", label: "預計公布結果", type: "datetime-local" },
  { key: "semesterFee", label: "學期社費", type: "number" },
  { key: "feeDue", label: "社費繳費期限", type: "date", hint: "超過期限只會標示「已逾期」，要不要改成單堂社員由幹部手動決定" },
  { key: "intro", label: "申請頁說明", type: "textarea", rows: 4 },
  { key: "questions", label: "表單問題工具", type: "questions" },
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
    : `<div class="sub-panel"><div class="admin-toolbar"><h4>學期社員中選名單</h4><span class="spacer"></span>
      <button type="button" class="btn-sm" data-import-winners>匯入 Excel</button>
      <input hidden type="file" accept=".xlsx" aria-label="匯入中選名單 Excel" data-winner-file></div>
      <p class="form-hint">只匯入中選者名單（.xlsx）。每列一個學號，多欄檔案請保留「學號」欄名。所有本期有效學號都列為中選，其他欄位不影響結果。</p>
      <p class="form-hint" role="status" data-import-msg></p>
      <div id="dec-member"></div></div>
    <div class="admin-toolbar"><button class="btn-sm dark" data-save-decisions type="button">儲存名單</button>
      <span class="form-hint" id="decision-count" aria-live="polite"></span></div>
    <p class="form-hint">其餘有效申請者自動列入候補，最終名單公布時仍未遞補者成為單堂社員。</p>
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
  const qs = (r?.questions || []).map((q,i)=>typeof q==="string" ? {id:"q"+i,label:q} : q);
  return [
    { key: "name", label: "姓名", type: "view" },
    { key: "createdAt", label: "申請時間", type: "view", text: a => new Date(a.createdAt).toLocaleString("zh-TW", { timeZone: "Asia/Taipei", year: "numeric", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }) },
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

function bindMembershipStaff(box, r, rerender) {
  const historySheet = setupSemesterTools(box,r);
  const apps = () => Store.all("applications").filter(a => a.roundId === (r && r.id));
  const decOf = sid => (Store.all("decisions").find(d => d.roundId === r.id && d.sid.toUpperCase() === String(sid).toUpperCase()) || {}).decision;
  const preview = box.querySelector("#dec-member");
  let winners = Store.all("decisions").filter(d => d.roundId === r.id && d.decision === "member").map(d => upper(d.sid));
  function refreshCandidates() {
    const eligible = eligibleApplicants(r.id);
    const selected = new Set(winners.filter(sid => eligible.has(sid)));
    const bad = winners.filter(sid => !eligible.has(sid));
    const m = [...selected], sg = [...eligible].filter(sid => !selected.has(sid));
    const old = new Set(Store.all("decisions").filter(d => d.roundId === r.id && d.decision === "member").map(d => upper(d.sid)));
    const added = m.filter(sid => !old.has(sid)).length;
    const removed = old.size - m.length + added;
    box.querySelector("#decision-count").textContent = `中選 ${m.length} 人、候補 ${sg.length} 人（新增 ${added}、移出 ${removed}）` +
      (bad.length ? `，無效 ${bad.length} 人` : "");
    const bySid = new Map(apps().map(a => [upper(a.sid), a]));
    const draftCols = appCols(r, sid => selected.has(upper(sid)) ? "member" : null);
    const open = preview.querySelector("details")?.open;
    preview.innerHTML = winners.length ? `<details class="stage-more" ${open ? "open" : ""}>
      <summary>查看中選名單（${winners.length} 人）</summary>
      ${editableTable("winner-preview", draftCols, m.map(sid => bySid.get(sid)).filter(Boolean), {noDelete:true})}
      ${bad.length ? `<p class="form-hint">無法核對的學號：${bad.map(esc).join("、")}</p>` : ""}
    </details>` : "";
    return {m,sg,bad};
  }
  if (preview) {
    bindWinnerImport(box, r, ids => {
      winners = ids;
      preview.dataset.dirty = "1";
      refreshCandidates();
      box.querySelector("#publish-msg").textContent = "";
    });
    refreshCandidates();
  }
  gridTools(box,"applications",appCols(r,decOf),apps(),"申請名單_"+r.semester);
  gridTools(box,"final",FINAL_COLS,r.finalMembers || [],"最終名單_"+r.semester);
  if (r.published && !r.finalized) {
    const {chosen,waiting}=roundLists(r);
    gridTools(box,"waiting",WAIT_COLS,waiting,"候補名單_"+r.semester);
    gridTools(box,"users",feeCols(),chosen,"社費_"+r.semester,{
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
      if (which === "pastMembers" || which === "pastApps") {
        const sheet = historySheet?.(which);
        if (!sheet) return;
        return cp ? copySheet(sheet.cols, sheet.rows) : downloadSheet(sheet.name, sheet.cols, sheet.rows);
      }
      const now = currentRound();
      const [cols, rows, name] = which === "apps" ? [appCols(r, decOf), apps(), `學期社員申請_${r.semester}`]
        : which === "waiting" ? [WAIT_COLS, roundLists(now).waiting, `候補名單_${r.semester}`]
        : which === "final" ? [FINAL_COLS, now.finalMembers || [], `學期社員名單_${r.semester}`]
        : [feeCols(), roundLists(now).chosen, `學期社費_${r.semester}`];
      return cp ? copySheet(cols, rows) : downloadSheet(name, cols, rows);
    }
    if (t.closest("[data-edit-round]")) {
      return openEditor({ title: "編輯申請設定", fields: ROUND_FIELDS, value: r,
        onSave: v => { Store.setSetting("apply", { ...r, ...v }); if (!storageOk()) return false; rerender(); } });
    }
    if (t.closest("[data-new-round]")) {
      if (r && !r.finalized && !await confirmAction("建立新學期", "繼續建立", "本期尚未定案。開新學期後本期將僅供查閱，確定繼續？")) return;
      if (preview?.dataset.dirty) return toast("請先儲存名單");
      return openEditor({ title: "開新一輪申請", saveLabel: "建立", fields: ROUND_FIELDS,
        value: { semester: "", semesterFee: r ? r.semesterFee : 2000, intro: r ? r.intro : "", questions: r?.questions || [], nextOpen: "" },
        onSave: v => {
          Store.setSetting("apply", { ...v, id: `round-${Date.now().toString(36)}`, published: false });
          if (!storageOk()) return false;
          Store.flush().then(ok => {
            if (!ok) return;
            toast("已建立新學期，可切換學期篩選查看歷屆名單");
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
      const controls = box.querySelectorAll("[data-save-decisions],[data-publish],[data-import-winners]");
      controls.forEach(el => el.disabled = true);
      try {
        const result = await saveLists(m, sg, publish);
        if (result.ok) return result;
        box.querySelector("#publish-msg").textContent = ({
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
      if (!m.length && !await confirmAction("清空錄取草稿", "清空草稿", "確定清空草稿並將全部有效申請者列為候補？", true)) return;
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
      if (problem) return;
      if (!await confirmAction("公布錄取結果", "確認公布", `將通知 ${m.length} 位學期社員。${sg.length} 位候補暫時不會收到通知。`)) return;
      const latest = refreshCandidates();
      if (!pub.isConnected || latest.bad.length || latest.m.join()!==m.join() || latest.sg.join()!==sg.join()) return toast("名單已變更，請重新確認");
      const res = await commit(m, sg, true);
      if (!res) return;
      toast(`已公布：中選 ${res.member} 人、候補 ${res.single} 人，接著對帳`);
      return rerender();
    }
    const move = t.closest("[data-demote],[data-promote]");
    if (move) {
      const down = move.hasAttribute("data-demote");
      if (!down && r.semesterFee && !bankReady()) return toast("請先完成收款設定再遞補");
      if (!await confirmAction("調整錄取名單", down ? "移至候補" : "確認遞補", down ? "確定將這位社員移到候補名單？" : "遞補後將寄送繳費通知。")) return;
      move.disabled = true;
      const res = await Api.staffSetDecision(r.id, down ? move.dataset.demote : move.dataset.promote, down ? "single" : "member");
      toast(res.ok ? (down ? "已改為單堂社員（定案時生效）" : "已遞補，請查看中選名單的通知狀態") : res.code === "overdue" ? "請先更新已過期的繳費期限" : "沒有完成，請重新整理再試");
      return rerender();
    }
    const fin = t.closest("[data-finalize]");
    if (fin) {
      if (!await confirmAction("學期名單定案", "確認定案", "定案後將通知單堂社員，確定繼續？")) return;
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
    const actions = box.querySelectorAll("[data-save-decisions],[data-publish]");
    actions.forEach(el => el.disabled = true);
    const active = () => button.isConnected && !button.closest("[hidden]") && currentRound()?.id === round.id;
    button.disabled = true;
    msg.textContent = "正在核對本期申請名單…";
    try {
      const {ids, waiting, duplicates} = await readWinnerSheet(file, round);
      msg.textContent = "";
      if (!active()) return toast("名單或學期已變更，請重新匯入。");
      const summary = `中選 ${ids.length} 人、候補 ${waiting} 人` + (duplicates ? `，已合併 ${duplicates} 筆重複學號` : "");
      if (!await confirmAction("匯入中選名單", "帶入草稿", `${summary}。${waiting===0?"本期所有有效申請者都會中選，請確認是否正確。":""}檔案內所有學號都將列為中選，不讀取結果欄。帶入後取代目前草稿，尚不會儲存或公布。`)) return;
      if (!active()) return toast("名單或學期已變更，請重新匯入。");
      onImport(ids);
      msg.textContent = `已帶入 ${ids.length} 人，請核對後儲存名單。`;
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
  const section = head.parentElement;
  const status = head.querySelector(".event-status");
  const title = head.querySelector("h3");
  const label = title.textContent;
  head.insertAdjacentHTML("beforeend", `<select class="term-filter" aria-label="篩選社員申請學期" data-term>
    ${staffRounds().map(r=>`<option value="${esc(r.id)}">${esc(r.semester)} · ${esc(r.openAt.slice(0,10))}${r.id===current.id?"（本期）":""}</option>`).join("")}
    </select>`);
  const select = head.querySelector("[data-term]");
  select.value=current.id;
  styleTermMenu(select);
  const live = document.createElement("div");
  while (head.nextSibling) live.append(head.nextSibling);
  section.append(live);
  const history = document.createElement("div");
  history.dataset.history = "";
  history.hidden = true;
  section.append(history);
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
    const result = a => RESULT_LABEL[a.result] || ({member:"中選",single:"候補"})[decisions.get(upper(a.sid))] || "未定";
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
      return `<div class="admin-toolbar"><h4>${title}（${rows.length} 人）</h4><span class="spacer"></span>${rows.length ? exportButtons(key) : ""}</div>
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
  root.innerHTML = `<p class="form-hint">姓名、學號、系級、Email 由帳號帶入，申請人只能查看。以下可新增其他問題。</p>
    <button type="button" class="btn-sm caramel">＋ 新增問題</button>`;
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
