/* ---------- 報名互動 ---------- */
function bindRegistration(c) {
  const rerender = () => updateRegistration(c, true);
  const form = $("#reg-form");
  form?.addEventListener("change", () => { delete form.dataset.rid; });
  form?.addEventListener("submit", async e => {
    e.preventDefault();
    if (!form.reportValidity()) return;
    const btn = $("#reg-submit"), msg = $("#reg-msg");
    if (btn.disabled) return;
    btn.disabled = true;
    const label = btn.textContent;
    btn.innerHTML = `<span class="spinner"></span> 處理中，請不要關閉頁面…`;
    msg.textContent = "";
    form.dataset.rid = form.dataset.rid || newRequestId();   // 同一次送出（含重試）用同一個編號
    const sid = form.session.value, requestId = form.dataset.rid;
    let res;
    try {
      res = await callWithRetry(() => Api.register(sid, requestId));
    } catch {
      btn.disabled = false; btn.textContent = label;
      msg.innerHTML = `<b>網路不穩，報名沒有送出</b>，請再按一次（不會重複報名）。`;
      return;
    }
    if (res.ok || res.code === "waitlist_only") { rerender(); return; }
    if (res.code === "full") {
      rerender();
      const notice = $("#reg-msg") || $("#wait-msg");
      if (notice) notice.textContent = $("#reg-form") ? "這個場次剛好額滿了，請改選其他場次或加入候補。" : "場次已滿，請確認候補場次。";
      return;
    }
    if (["already_registered", "already_waiting", "duplicate_request", "not_open"].includes(res.code)) { rerender(); return; }
    btn.disabled = false; btn.textContent = label;
    msg.innerHTML = `<b>${REG_MSG[res.code] || "報名失敗，請再試一次"}</b>`;
  });
  bindWaitlist(c);
  bindCompletion(c);
  setupSignupShortcut();
}

function bindCompletion(c) {
  const cancel = $("#cancel-hold");
  const submit = $("#done-submit");
  cancel?.addEventListener("click", async () => {
    if (cancel.disabled || submit?.disabled) return;
    const warning = cancel.dataset.paid === "true" ? "\n\n若已匯款，請保留名額並聯絡幹部。" : "";
    if (!await confirmAction("取消保留名額", "釋出名額", "確定要取消保留名額嗎？\n取消後將立即釋出名額，無法保證能再次報名原場次。" + warning, true)) return;
    cancel.disabled = true;
    if (submit) submit.disabled = true;
    const msg = $("#cancel-msg");
    msg.textContent = "正在取消保留名額…";
    const id = cancel.dataset.reg;
    try {
      const res = await Api.cancelHold(id);
      if (!res.ok && !["changed", "not_found"].includes(res.code)) throw Error("cancelHold");
      try { sessionStorage.removeItem(`ym-companions:${currentUserId()}:${id}`); } catch {}
      await refreshSeats(c);
      updateRegistration(c, true);
      toast(!res.ok ? "報名狀態已變更，請確認目前狀態" : res.code === "expired" ? "保留名額已逾期" : "已取消保留名額");
    } catch {
      msg.textContent = "無法確認取消結果，請重新整理確認報名狀態。";
      cancel.disabled = false;
      if (submit) submit.disabled = false;
    }
  });
  const f = $("#done-form");
  if (!f) return;
  const reg = Store.get("registrations", f.dataset.reg);
  const warning = $("#expiry-warning");
  function warnExpiry() {
    if (!warning?.isConnected || !reg) return;
    const left = holdExpiry(reg).getTime() - Date.now() - serverOffset;
    warning.hidden = left > 30 * 60000;
    if (!warning.hidden) warning.textContent = left > 0
      ? `保留名額剩下 ${Math.ceil(left / 60000)} 分鐘，請在期限內完成報名。`
      : "保留已逾期，請勿匯款。若已匯款請聯絡幹部。";
    if (left > 0) setTimeout(warnExpiry, Math.min(left, 60000));
    else if (!submit?.disabled) updateRegistration(c);
  }
  warnExpiry();
  const key = `ym-companions:${currentUserId()}:${f.dataset.reg}`;
  const hint = document.createElement("p");
  hint.className = "form-hint";
  hint.setAttribute("role", "status");
  f.friends.after(hint);
  hint.hidden = true;
  try {
    const draft = JSON.parse(sessionStorage.getItem(key) || "null");
    if (draft?.until > Date.now()) {
      f.friends.value = draft.value;
      hint.hidden = false;
      hint.textContent = "已還原共同參與人，尚未送出。";
    }
  } catch {}
  f.friends.addEventListener("input", () => {
    try {
      const value = f.friends.value;
      if (value) sessionStorage.setItem(key, JSON.stringify({ value, until: Date.now() + HOLD_HOURS * 3600000 }));
      else sessionStorage.removeItem(key);
      hint.hidden = !value;
      hint.textContent = value ? "共同參與人已暫存在這個分頁，尚未送出。" : "";
    } catch { hint.hidden = false; hint.textContent = "無法暫存，請勿重新整理。"; }
  });
  f.addEventListener("submit", async e => {
    e.preventDefault();
    if (!f.reportValidity()) return;
    const btn = $("#done-submit"), msg = $("#done-msg");
    if (btn.disabled || cancel?.disabled) return;
    const transfer = readTransferTime(f), friends = f.friends.value.trim(), last5 = f.last5?.value.trim() || "";
    if (transfer && !holdExpired(reg)) {
      if (transfer < holdMinute(reg)) { msg.textContent = REG_MSG.before_hold; return; }
      if (transfer > NOW().slice(0,16).replace("T"," ")) { msg.textContent = REG_MSG.transfer_at_required; return; }
    }
    btn.disabled = true;
    const label = btn.textContent;
    btn.innerHTML = `<span class="spinner"></span> 送出中…`;
    let res;
    try { res = await callWithRetry(() => Api.complete(f.dataset.reg, friends, last5, transfer)); }
    catch { btn.disabled = false; btn.textContent = label; msg.innerHTML = "<b>網路不穩，沒有送出</b>，請再按一次。"; return; }
    if (res.ok || res.code === "expired") {
      try { sessionStorage.removeItem(key); } catch {}
      updateRegistration(c, true);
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
    if (res.ok || ["already_registered", "already_waiting"].includes(res.code)) { updateRegistration(c, true); return; }
    if (res.code === "seat_available") { await refreshSeats(c); updateRegistration(c, true); return; }
    b.disabled = false; b.textContent = "加入候補 →";
    $("#wait-msg").innerHTML = `<b>${REG_MSG[res.code] || "失敗，請再試一次"}</b>`;
  });
}

// 倒數：時間到自動顯示報名表，不用重新整理
let countdownTimer = null, countdownTransition = null;
function startCountdowns(c) {
  clearInterval(countdownTimer);
  clearTimeout(countdownTransition);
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
    if (reached) {
      clearInterval(countdownTimer);
      countdownTransition = setTimeout(() => updateRegistration(c), 300 + Math.random() * 700);
    }
  };
  countdownTimer = setInterval(tick, 1000);
  tick();
}

// 剩餘名額：每 15～25 秒更新一次（時間錯開，避免大家同時查詢）；分頁在背景時暫停
let seatTimer = null, seatGeneration = 0;
function stopSeatPolling() {
  ++seatGeneration;
  clearTimeout(seatTimer);
}
// 名額變動時保留仍可用的選擇，避免重建海報、附件或付款欄位。
function updateRegistration(c, focus = false) {
  const box = $("#action-box"), user = currentUser();
  const selected = $("#reg-form :checked")?.value;
  const requestId = $("#reg-form")?.dataset.rid;
  const wait = $("#wait-session")?.value;
  const active = document.activeElement;
  const hadFocus = box.contains(active);
  box.innerHTML = actionBox(c, user);
  updateEventSummary(c);
  const pick = Array.from(box.querySelectorAll("input[name=session]")).find(el => el.value === selected);
  if (pick) {
    pick.checked = true;
    if (requestId) pick.form.dataset.rid = requestId;
  }
  const select = $("#wait-session");
  if (select && Array.from(select.options).some(opt => opt.value === wait)) select.value = wait;
  bindRegistration(c);
  if (selected && !pick && !focus) {
    const msg = $("#reg-msg") || $("#wait-msg");
    if (msg) msg.textContent = "原場次已截止、額滿或開放候補，請重新選擇。";
  }
  if (focus) focusRegistration();
  else if (hadFocus) (active.id && document.getElementById(active.id) || pick || select || box).focus({ preventScroll: true });
}
let shortcutObserver;
function setupSignupShortcut() {
  shortcutObserver?.disconnect();
  $("#signup-shortcut")?.remove();
  if (!("IntersectionObserver" in window)) return;
  const label = $("#done-form") ? "繼續完成報名" : $("#reg-form") ? "立即報名"
    : $("#wait-form") ? "查看候補場次" : $('#action-box a[href^="login.html"]') ? "立即報名" : "";
  if (!label) return;
  const btn = document.createElement("button");
  btn.id = "signup-shortcut";
  btn.className = "btn";
  btn.type = "button";
  btn.hidden = true;
  btn.textContent = label;
  btn.setAttribute("aria-controls", "action-box");
  btn.addEventListener("click", focusRegistration);
  $("#article").appendChild(btn);
  shortcutObserver = new IntersectionObserver(([entry]) => {
    btn.hidden = entry.isIntersecting || entry.boundingClientRect.top < 0;
  }, { rootMargin: "0px 0px -72px 0px" });
  shortcutObserver.observe($("#action-box"));
}
function focusRegistration() {
  const box = $("#action-box");
  box.focus({ preventScroll: true });
  box.scrollIntoView({ block: "start" });
}
function updateEventSummary(c) {
  const badge = $("#article .article-head .event-status");
  const phase = phaseOf(c);
  if (badge) {
    const status = signupBadge(c, phase);
    badge.className = "event-status " + status.cls;
    badge.textContent = status.label;
  }
  const table = $("#article > .schedule-list");
  if (table) table.outerHTML = sessionTable(c, ["single", "general"].includes(phase), false, feeFor(c,currentUser()?.role || "general"));
}
async function refreshSeats(c, generation = seatGeneration) {
  try {
    const availability = () => openSessions(c).map(s => hasQueue(s) ? "queue" : remaining(s) ? "open" : "full").join();
    const before = availability();
    const rows = await Api.seatCounts(c.id, () => generation === seatGeneration);
    if (generation !== seatGeneration) return;
    const changed = before !== availability();
    if (changed && ($("#reg-form") || $("#wait-form")) && !$("#action-box button:disabled")) {
      updateRegistration(c);
      return;
    }
    if (changed) updateEventSummary(c);
    rows.forEach(r => {
      const left = Math.max(0, r.capacity - r.taken);
      document.querySelectorAll(`[data-left="${r.session_id}"]`).forEach(el => { el.textContent = el.tagName === "B" ? left : (left ? `剩 ${left} 位` : "額滿"); });
      const pick = document.querySelector(`[data-pick="${r.session_id}"]`);
      if (pick && pick.querySelector("[data-left]")) pick.classList.toggle("full", left <= 0);
    });
  } catch {}
}
function startSeatPolling(c) {
  stopSeatPolling();
  const generation = seatGeneration;
  const availability = () => signupSessions(c,currentUser()?.role || "general").map(s=>s.id).join(",");
  let available = availability();
  function schedule() {
    if (generation !== seatGeneration || phaseOf(c) === "done") return;
    seatTimer = setTimeout(async () => {
      if (generation !== seatGeneration) return;
      if (!document.hidden) {
        if (available !== availability() && !$("#action-box button:disabled")) {
          available = availability();
          if ($("#reg-form") || $("#wait-form") || ($("#done-form") && !openSessions(c).some(s=>s.id===Store.get("registrations",$("#done-form").dataset.reg)?.sessionId))) updateRegistration(c);
          else updateEventSummary(c);
        }
        if (phaseOf(c) !== "done" && !$("#action-box button:disabled")) await refreshSeats(c, generation);
      }
      schedule();
    }, 15000 + Math.random() * 10000);
  }
  schedule();
}

PAGES["event-detail"] = function () {
  const c = findClass(getParam("id"));
  if (!c) { stopSeatPolling(); $("#article").innerHTML = `<p class="empty">${siteCopy("home","noEvent")}</p>`; return; }
  const user = currentUser();
  const ph = phaseOf(c);
  document.title = `${c.title}｜${SITE.fullName}`;
  // 幹部：只留社課管理（內容由 staff.js 的 renderClassStaff 畫）
  if (user && user.role === "staff" && (!Store.live || Backend.canManage("operations"))) {
    clearInterval(countdownTimer); clearTimeout(countdownTransition); stopSeatPolling();
    $("#article").innerHTML = `<div id="staff-class"></div>`;
    return;
  }
  $("#article").innerHTML = `
    <div class="article-head"><div class="meta">${c.type === "class" ? "" : `<span class="badge ${esc(c.type)}">活動</span>`}${(b => `<span class="event-status ${b.cls}">${b.label}</span>`)(signupBadge(c, ph))}</div>
      <h1>${esc(c.title)}</h1></div>
    <p class="event-fee">${feeLine(c)}</p>
    ${sessionTable(c, ["single", "general"].includes(ph), false, feeFor(c,user?.role || "general"))}
    ${c.desc || c.media?.length || c.photos?.length ? `<div class="detail-grid${c.media?.length || c.photos?.length ? "" : " text-only"}">
      <div class="cover-box">${c.media?.[0] || c.photos?.[0] ? coverHTML(c, "square") : ""}</div>
      <div>${c.desc ? articleHTML(c.desc) : ""}</div>
    </div>` : ""}
    ${c.media && c.media.length ? `<h3 class="sub-h">海報與附件</h3>${Media.gallery(c.media)}` : ""}
    <h3 class="sub-h">報名</h3><div class="action-box" id="action-box" tabindex="-1">${actionBox(c, user)}</div>
    <div id="staff-class"></div>`;

  bindMediaLightbox(c.media);
  bindRegistration(c);
  startCountdowns(c);
  startSeatPolling(c);
  if (location.hash === "#action-box") {
    focusRegistration();
    history.replaceState(history.state, "", location.pathname + location.search);
  }
};
