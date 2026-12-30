/* ---------- 社員管理頁 ---------- */
const memberState = { q: "", role: "all" };
const DELETE_USER_HINT = "只能刪除非社員，請先把身分組改成「非社員」再刪除";
const DEMO_USER_HINT = "預覽切換身分用的帳號，身分組固定、不能刪除";
let memberCtx = {};
function editStaffJob(user) {
  const staff = user.role === "staff";
  const editor = openEditor({
    title: "幹部任免 · " + user.name + "（" + (user.sid || user.email) + "）",
    fields: [{ key: "title", label: "幹部職稱", hint: "限 40 字。所有幹部皆可管理社務與網站內容。" }],
    value: { title: user.staffTitle || "" },
    saveLabel: staff ? "儲存職稱" : "任命為幹部",
    onSave: async ({ title }) => {
      if ([...title].length > 40) { toast("職稱最多 40 字"); return false; }
      if (!staff && !await confirmAction("任命幹部", "確認任命", `確認授予 ${user.name} 社務與內容管理權限？`)) return false;
      await submitStaffJob(user, "both", title);
    },
  });
  if (staff) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn-sm danger-btn";
    button.textContent = "卸任";
    button.onclick = async () => {
      if (await confirmAction("卸任幹部", "確認卸任", `${user.name} 將轉為非社員，清空職稱並保留繳費紀錄。之後可在會員名單調整身分。`,true))
        await submitStaffJob(user, "general", "");
    };
    editor.querySelector(".modal-actions").prepend(button);
  }
}
async function submitStaffJob(user, action, title) {
  try {
    if (!await Store.flush()) return toast("名單尚未同步，請重新整理後再試");
    const result = await Api.setStaff(user, action, title);
    if (result.ok) return location.reload();
    toast(({ forbidden: "請使用有任免權的社團帳號", stale: "身分已變更，請重新整理名單", invalid: "請檢查職務與職稱" })[result.code] || "任免失敗，請重新整理確認");
  } catch { toast("無法確認任免結果，請重新整理名單"); }
}
function renderMembers() {
  const root = $("#members");
  if (!isStaff()) {
    root.innerHTML = `<div class="notice-box"><h3>這裡是幹部專用頁面</h3><p>只有幹部帳號可以進入。</p><p class="form-hint" style="margin-top:8px">預覽版：用頁尾「預覽身分」切換成「幹部」。</p></div>`;
    return;
  }
  const rerender = () => { const y = scrollY; renderMembers(); scrollTo(0, y); };
  const users = Store.all("users");
  const directory = Store.live ? Api.getStaffDirectory?.() : null;
  const count = r => users.filter(u => u.role === r).length;
  const ucols = [
    { key: "name", label: "姓名", width: "6em" }, { key: "sid", label: "學號", width: "8em" }, { key: "dept", label: "系級", width: "6em" },
    { key: "email", label: "Email（Google 帳號）", type: "view" },
    { key: "role", label: "身分組", type: "select", options: ROLE_OPTS.filter(([v]) => v !== "staff"),
      readOnly: r => r.role === "staff", text: r => optLabel(ROLE_OPTS, r.role), locked: u => Store.isDemoUser(u) && DEMO_USER_HINT },
    { key: "staffTitle", label: "幹部職稱", type: "view", text: u => u.staffTitle || "",
      html: u => {
        if (!directory) return esc(u.staffTitle || "");
        if (u.id === currentUser().id) return esc(u.staffTitle || "社團帳號");
        const staff = u.role === "staff";
        const label = staff ? u.staffTitle || "幹部" : "任免";
        return `<button type="button" class="btn-sm" data-job="${esc(u.id)}" title="${staff ? "修改職稱或卸任" : "任命為幹部"}">${esc(label)}</button>`;
      } },
  ];
  const urows = users.filter(u => (memberState.role === "all" || u.role === memberState.role) &&
    (!memberState.q || [u.name, u.sid, u.dept, u.email].join(" ").toLowerCase().includes(memberState.q.toLowerCase())));
  const inRound = ["open", "closed"].includes(roundState()) || isReconciling();

  root.innerHTML = `
    <div class="stat-row">${ROLE_OPTS.map(([r, l]) => `<div><b>${count(r)}</b>${l}</div>`).join("")}</div>
    ${inRound ? `<div class="notice-box" style="max-width:none;text-align:left">學期社員名單還沒定案：下面顯示的是「上次定案的身分組」，但幹部以外的人報名時一律算非社員，定案後才更新。</div>` : ""}
    <p class="form-hint" style="margin:10px 0">學期社員申請、匯回抽選結果、公布結果和學期社費對帳，都在 <a href="membership.html" style="text-decoration:underline">成為社員</a> 頁。這裡可以個別修改某個人的身分組或資料。</p>
    <p class="form-hint" style="margin:0 0 10px">Email 由 Google 登入帳號自動帶入，無法手動修改。${directory ? "按「任免」任命幹部，點選現任幹部的職稱可修改職稱或卸任。" : "僅限社團帳號任免幹部及修改幹部職稱。"}只能刪除非社員帳號。</p>
    <div class="admin-toolbar">
      <input class="search" aria-label="搜尋姓名、學號、系級" placeholder="搜尋姓名、學號、系級" value="${esc(memberState.q)}" data-f="q">
      <select data-f="role"><option value="all">全部身分</option>${ROLE_OPTS.map(([v, l]) => `<option value="${v}" ${memberState.role === v ? "selected" : ""}>${l}</option>`).join("")}</select>
      <span class="spacer"></span>${exportButtons("users")}
    </div>
    ${editableTable("users", ucols, urows, { empty: "找不到符合的人", canDelete: u => u.role === "general" && !Store.isDemoUser(u), deleteHint: u => Store.isDemoUser(u) ? DEMO_USER_HINT : DELETE_USER_HINT })}
    ${Store.live ? "" : `<p class="form-hint" style="text-align:center;margin-top:30px">預覽版資料只存在這個瀏覽器。<button class="view-more" id="reset-db" type="button">重設成範例資料</button></p>`}`;
  gridTools(root,"users",ucols,urows,"會員名單");
  memberCtx = { ucols, urows };

  if (root._bound) return;
  root._bound = true;
  bindTables(root, {
    // 學號：格式（1 個大寫英文字母＋9 位數字）、不能和別人重複
    onEdit: (t, id, k, v) => {
      if (k === "email") return "Email 由登入帳號自動帶入";
      if (k === "staffTitle" || (k === "role" && (v === "staff" || Store.get("users", id)?.role === "staff")))
        return "請由社團帳號使用幹部任免功能";
      if (k !== "sid") return true;
      const sid = normSid(v);
      if (!SID_RE.test(sid)) return `${SID_MSG}，沒有儲存`;
      if (Store.all("users").some(u => u.id !== id && String(u.sid || "").toUpperCase() === sid)) return `學號 ${sid} 已經是別人的了，沒有儲存`;
      Store.update("users", id, { sid }); return false;
    },
    // 防呆：只能刪非社員（以會員名單上的身分組為準），其他身分要先改成非社員
    onDelete: (t, id) => { const u = Store.get("users", id); return u && Store.isDemoUser(u) ? DEMO_USER_HINT : u && u.role !== "general" ? DELETE_USER_HINT : true; },
    after: k => { if (["delete", "role"].includes(k)) rerender(); },
  });
  root.addEventListener("input", e => {
    if (e.target.dataset.f !== "q") return;
    memberState.q = e.target.value;
    clearTimeout(root._t);
    root._t = setTimeout(() => { rerender(); const s = root.querySelector(".search"); s.focus(); s.setSelectionRange(s.value.length, s.value.length); }, 300);
  });
  root.addEventListener("change", e => { if (e.target.dataset.f === "role") { memberState.role = e.target.value; rerender(); } });
  root.addEventListener("click", e => {
    const job = e.target.closest("[data-job]");
    if (job && Store.live && Api.getStaffDirectory?.()) {
      const user = Store.all("users").find(u => u.id === job.dataset.job);
      if (user && user.id !== currentUser().id) editStaffJob(user);
      return;
    }
    const cp = e.target.closest("[data-copy]"), ex = e.target.closest("[data-export]");
    if (cp || ex) { const m = memberCtx; cp ? copySheet(m.ucols, m.urows) : downloadSheet(`會員名單_${today()}`, m.ucols, m.urows); }
    if (e.target.closest("#reset-db")) { Store.reset(); toast("已重設"); rerender(); }
  });
}
