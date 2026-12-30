/* =========================================================
   成為社員（membership.html）
   一般人：社員制度與權益、申請學期社員、看自己的結果、學期社員繳費（填末五碼）
   幹部：編輯／開新一輪申請、匯出申請名單、匯回學期社員名單並自動計算候補、公布結果、社費對帳與手動遞補、定案最終名單
   ========================================================= */

const FEE_STATUS = { unpaid: ["待繳費", "soon"], reviewing: ["已匯款・待對帳", "soon"], paid: ["已繳清", "open"] };
const RESULT_LABEL = { member: "學期社員", single: "單堂社員", none: "未錄取" };
const roundPeriod = r => `${fmtDate(r.openAt)} – ${fmtDate(r.closeAt)}`;

const profileQuestion = label => /^(姓名|學號|系級|e-?mail|電子郵件|電子信箱)$/i.test(label.replace(/[\s:：*＊]/g,""));
function applicationQuestions(r) {
  return (r.questions || []).map((q,i) => typeof q === "string"
    ? {id:"q"+i, label:q, type:"long", required:false, options:[]} : q)
    .filter(q=>!profileQuestion(q.label));
}
function questionHTML(q) {
  const id=esc(q.id), label=esc(q.label)+(q.required ? ' <span class="req">*</span>' : "");
  const required=q.required ? "required" : "";
  if (q.type==="single" || q.type==="multi") {
    const radio=q.type==="single";
    return `<div class="form-row" role="group" aria-labelledby="${id}-label">
      <label id="${id}-label">${label}（${radio?"單選":"可複選"}）</label>
      <div class="question-options">${q.options.map(option=>`<label><input type="${radio?"radio":"checkbox"}" name="${id}" value="${esc(option)}" ${radio?required:""}>${esc(option)}</label>`).join("")}</div></div>`;
  }
  return `<div class="form-row"><label for="${id}">${label}</label>${q.type==="short"
    ? `<input id="${id}" name="${id}" type="text" ${required}>`
    : `<textarea id="${id}" name="${id}" rows="3" ${required}></textarea>`}</div>`;
}

function membershipStatusHTML(r, user, app) {
  const st = roundState(r);
  const explore = !user || user.role === "general"
    ? '<a class="btn next-step" href="event.html?audience=general">查看開放非社員的活動 →</a>'
    : '<a class="btn next-step" href="event.html">查看近期活動 →</a>';
  const next = r && r.nextOpen ? esc(r.nextOpen) : "請留意公告與 IG";

  if (st === "none" || st === "before") {
    return `<div class="apply-status">
      <span class="event-status closed">非申請期間</span>
      <h2>目前不是學期社員申請期間</h2>
      <p><b>下次申請開放：</b>${st === "before" ? esc(r.openAt.slice(0,4)) + "/" + fmtDate(r.openAt) : next}</p>
      ${st === "before" && r.semesterFee != null ? `<p>學期社費：NT$${r.semesterFee}</p>` : ""}
      ${explore}
      ${st === "before" ? `<div class="countdown" data-target="${r.openAt}"><span>距離開放還有</span><b class="cd-time">--:--:--</b></div>` : ""}
      <p class="form-hint" style="margin-top:10px">${siteCopy("member","before")}</p>
    </div>`;
  }

  if (st === "open") {
    const head = `<span class="event-status open">申請中</span><h2>${esc(r.semester)} 學期社員申請</h2>
      <p>申請期間：<b>${roundPeriod(r)}</b>　結果公布：<b>${fmtDate(r.publishAt) || "截止後公布"}</b>　學期社費：<b>NT$${r.semesterFee}</b></p>
      ${!user ? `<a class="btn next-step" href="${loginLink()}">用 Google 登入後申請 →</a>`
        : !app && user.savedRole !== "staff" ? '<a class="btn next-step" href="#apply-form">前往申請 ↓</a>' : ""}`;
    const intro = r.intro ? `<div style="margin-top:12px">${articleHTML(r.intro)}</div>` : "";
    if (!user) return `<div class="apply-status">${head}${intro}</div>`;
    if (user.savedRole === "staff") return `<div class="apply-status">${head}${intro}<p style="margin-top:12px" class="form-hint">你是幹部，不需要申請。</p></div>`;
    if (app) return `<div class="apply-status">${head}<div class="notice-box" style="margin:16px 0 0;text-align:left"><h3>✅ ${siteCopy("member","receipt")}，請等候結果。</h3><p>送出時間 ${new Date(app.created_at).toLocaleString("zh-TW", { timeZone: "Asia/Taipei", year: "numeric", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}。結果會在 ${fmtDate(r.publishAt) || "截止後"} 公布在這裡。${siteCopy("member","results")}</p></div></div>`;
    return `<div class="apply-status">${head}${intro}
      <form id="apply-form" tabindex="-1" class="reg-form" style="margin-top:18px">
        <div class="form-row two">
          <div><label for="a-name">姓名</label><input id="a-name" value="${esc(user.name)}" readonly></div>
          <div><label for="a-sid">學號</label><input id="a-sid" value="${esc(user.sid)}" readonly></div>
        </div>
        <div class="form-row two">
          <div><label for="a-dept">系級</label><input id="a-dept" value="${esc(user.dept || "")}" readonly></div>
          <div><label for="a-email">Email</label><input id="a-email" value="${esc(user.email)}" readonly></div>
        </div>
        <p class="form-hint" style="margin:-8px 0 14px">姓名、學號、系級和 Email 由帳號資料自動帶入。</p>
        ${applicationQuestions(r).map(questionHTML).join("")}
        <div class="form-row"><div class="checks"><label><input type="checkbox" required>我已閱讀並同意 <a href="faq.html#privacy" style="text-decoration:underline">隱私權政策</a></label></div></div>
        <button class="btn" type="submit" id="apply-submit" style="width:100%;justify-content:center">送出申請 →</button>
        <div class="reg-msg" id="apply-msg" role="status" aria-live="polite"></div>
      </form></div>`;
  }

  if (st === "closed") {
    return `<div class="apply-status"><span class="event-status soon">已截止・待公布</span><h2>${esc(r.semester)} 學期社員申請已截止</h2>
      <p>結果將於 <b>${fmtDate(r.publishAt) || "近期"}</b> 公布在這裡。${siteCopy("member","results")}</p>
      ${app ? `<p style="margin-top:8px">✅ ${siteCopy("member","receipt")}，請等候結果。</p>` : ""}
      </div>`;
  }

  // published
  const pendingFinal = isReconciling(r);
  const due = r.feeDue ? `<p>繳費期限：<b>${fmtDate(r.feeDue)}</b>，${siteCopy("member","overdue")}</p>` : "";
  if (!app) {
    return `<div class="apply-status"><span class="event-status closed">非申請期間</span><h2>${esc(r.semester)} 學期社員申請已結束</h2>
      <p>結果已經公布。<b>下次申請開放：</b>${next}</p>${explore}</div>`;
  }
  const res = app.result || "none";
  if (res === "member") {
    const fs = user.feeStatus || "unpaid";
    return `<div class="apply-status result-member"><span class="event-status open">申請結果</span>
      <h2>🎉 恭喜！你${pendingFinal ? "中選" : "是"} ${esc(r.semester)} 學期的學期社員</h2>
      ${pendingFinal ? `<p class="form-hint">${siteCopy("member","chosen")}</p>${due}` : ""}
      <p>學期社費：<span class="event-status ${FEE_STATUS[fs][1]}">${FEE_STATUS[fs][0]}</span></p>
      ${fs === "unpaid" && !bankReady() ? bankNotice() : fs === "unpaid" ? `
        ${bankInfo(r.semesterFee)}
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
      </div>`;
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
    ${benefitsHTML()}
    <ul class="membership-rules">${SiteContent.text("member","system").split("\n").map(line => {
      const colon = line.indexOf("：");
      return colon > 0
        ? `<li><strong>${esc(line.slice(0,colon))}</strong>${esc(line.slice(colon))}</li>`
        : `<li>${esc(line)}</li>`;
    }).join("")}</ul>`;
}

/* ---------- 頁面 ---------- */
let applicationTimer;
PAGES.membership = async function () {
  clearInterval(applicationTimer);
  const r = currentRound();
  const user = currentUser();
  const app = r && user ? await Api.myApplication(r.id) : null;   // 沒登入就沒有自己的申請，不用查
  $("#membership-status").innerHTML = membershipStatusHTML(r, user, app);
  $("#membership-system").innerHTML = membershipSystemHTML();

  const cd = $("#membership-status .countdown");
  if (cd) {
    const tick = () => {
      let left = Math.max(0, Math.floor((toDate(cd.dataset.target) - toDate(NOW())) / 1000));
      if (!left) { clearInterval(applicationTimer); return PAGES.membership(); }
      const d = Math.floor(left / 86400); left %= 86400;
      cd.querySelector(".cd-time").textContent = `${d ? `${d} 天 ` : ""}${String(Math.floor(left / 3600)).padStart(2, "0")}:${String(Math.floor(left % 3600 / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}`;
    };
    applicationTimer = setInterval(tick, 1000); tick();
  }

  const form = $("#apply-form");

  const draft=form && formDraft(form,["application",r.id,r.questions]);
  if (form) form.addEventListener("submit", async e => {
    e.preventDefault();
    if (!form.reportValidity()) return;
    const answers = {};
    const data = new FormData(form);
    for (const q of applicationQuestions(r)) {
      const values = data.getAll(q.id).map(v=>v.trim()).filter(Boolean);
      if (q.required && !values.length) {
        const field = form.elements.namedItem(q.id);
        (field?.[0] || field)?.focus();
        return toast("請回答「" + q.label + "」");
      }
      answers[q.id] = q.type === "multi" ? values : (values[0] || "");
    }
    const btn = $("#apply-submit");
    btn.disabled = true; btn.innerHTML = `<span class="spinner"></span> 送出中…`;

    let res;
    try { res = await callWithRetry(() => Api.submitApplication(r.id, answers)); }
    catch { btn.disabled = false; btn.textContent = "送出申請 →"; $("#apply-msg").textContent = "網路不穩，沒有送出，請再試一次"; return; }
    if (res.ok || res.code === "already_applied") {draft?.clear(); return PAGES.membership();}
    btn.disabled = false; btn.textContent = "送出申請 →";
    $("#apply-msg").innerHTML = `<b>${{ invalid_answer: "表單問題已更新或答案不完整，請重新整理後確認", staff_no_signup: "幹部不需要申請社員", closed: "申請已截止", not_open: "還沒開放申請", profile_incomplete: "請先到 Profile 補上學號" }[res.code] || "送出失敗，請再試一次"}</b>`;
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
      <p class="form-hint">還沒有建立任何一輪申請。建立後可以設定開放／截止時間、學期社費、表單問題，以及非申請期間顯示的「下次申請開放」。</p>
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
