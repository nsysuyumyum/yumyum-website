/* =========================================================
   成為社員（membership.html）
   一般人：社員制度與權益、申請學期社員、看自己的結果、學期社員繳費（填末五碼）
   幹部：編輯／開新一輪申請、匯出申請名單、匯回學期社員名單並自動計算候補、公布結果、社費對帳與自動遞補、定案最終名單
   ========================================================= */

const FEE_STATUS = { unpaid: ["待繳費", "soon"], reviewing: ["已匯款・待對帳", "soon"], paid: ["已繳清", "open"] };
const RESULT_LABEL = { member: "學期社員", single: "單堂社員", none: "未錄取" };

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

function membershipDate(value, withYear = false) {
  if (!value) return "";
  const prefix = withYear ? value.slice(0,4) + "/" : "";
  return prefix + fmtDate(value).replace("（","(").replace("）",")");
}

function roundTime(value) {
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? membershipDate(taipeiTime(ms), true) : "未設定";
}

function applicationPeriodHTML(r) {
  const date = value => esc(membershipDate(value) || "未設定");
  return `<span class="application-period"><span>${date(r.openAt)}</span><span><span>~</span><span>${date(r.closeAt)}</span></span></span>`;
}

function membershipStatusHTML(r, user, app) {
  const st = roundState(r);

  if (st === "none" || st === "before") {
    return `<div class="apply-status">
      <span class="event-status closed">非申請期間</span>
      <h2>目前不是學期社員申請期間</h2>
      ${st === "before" && r.semesterFee != null ? `<p>學期社費：NT$${r.semesterFee}</p>` : ""}
      ${st === "before" ? `<div class="countdown" data-target="${r.openAt}"><span>距離開放還有</span><b class="cd-time">--:--:--</b></div>` : ""}
      <p class="form-hint" style="margin-top:10px">${siteCopy("member","before")}</p>
    </div>`;
  }

  if (st === "open") {
    const head = `<span class="event-status open">開放中</span><h2>${esc(r.semester)} 學期社員申請</h2>
      <dl class="application-info">
        <div><dt>申請期間</dt><dd>${applicationPeriodHTML(r)}</dd></div>
        <div><dt>結果公布</dt><dd>${membershipDate(r.publishAt) || "截止後公布"}</dd></div>
        <div><dt>學期社費</dt><dd>NT$${r.semesterFee}</dd></div>
      </dl>
      ${!app && r.intro?.trim() ? `<div class="application-intro">
        ${articleHTML(r.intro)}
      </div>` : ""}
      <section class="application-rules" aria-labelledby="rules-title">
        <h3 id="rules-title">社員規則</h3>
        ${membershipRulesHTML()}
      </section>
      ${!user ? `<a class="btn next-step" href="${loginLink()}">用 Google 登入後申請 →</a>` : ""}`;
    if (!user) return `<div class="apply-status">${head}</div>`;
    if (user.savedRole === "staff") return `<div class="apply-status">${head}<p style="margin-top:12px" class="form-hint">你是幹部，不需要申請。</p></div>`;
    if (app) return `<div class="apply-status">${head}<div class="notice-box" style="margin:16px 0 0;text-align:left"><h3>✅ ${siteCopy("member","receipt")}，請等候結果。</h3><p>送出時間 ${roundTime(app.created_at)}。結果會在 ${membershipDate(r.publishAt) || "截止後"} 公布在這裡。${siteCopy("member","results")}</p></div></div>`;
    return `<div class="apply-status">${head}
      <button type="button" id="apply-toggle" class="btn next-step" aria-controls="apply-form" aria-expanded="false">立即申請</button>
      <form id="apply-form" hidden tabindex="-1" aria-label="社員申請表" class="reg-form" style="margin-top:18px">
        <h3>申請人資料</h3>
        <dl class="application-info application-profile">
          <div><dt>姓名</dt><dd id="a-name">${esc(user.name)}</dd></div>
          <div><dt>學號</dt><dd id="a-sid">${esc(user.sid)}</dd></div>
          <div><dt>系級</dt><dd id="a-dept">${esc(user.dept || "—")}</dd></div>
          <div><dt>Email</dt><dd id="a-email">${esc(user.email)}</dd></div>
        </dl>
        ${applicationQuestions(r).map(questionHTML).join("")}
        <div class="form-row"><div class="checks"><label><input type="checkbox" required>我已閱讀並同意 <a href="faq.html#privacy" style="text-decoration:underline">隱私權政策</a></label></div></div>
        <button class="btn" type="submit" id="apply-submit" style="width:100%;justify-content:center">送出申請 →</button>
        <div class="reg-msg" id="apply-msg" role="status" aria-live="polite"></div>
      </form></div>`;
  }

  if (st === "closed") {
    return `<div class="apply-status"><span class="event-status soon">已截止・待公布</span><h2>${esc(r.semester)} 學期社員申請已截止</h2>
      <p>結果將於 <b>${membershipDate(r.publishAt) || "近期"}</b> 公布在這裡。${siteCopy("member","results")}</p>
      ${app ? `<p style="margin-top:8px">✅ ${siteCopy("member","receipt")}，請等候結果。</p>` : ""}
      </div>`;
  }

  // published
  const pendingFinal = isReconciling(r);
  const deadline = app?.payBy || r.feeDue;
  const due = deadline ? `<p>繳費期限：<b>${membershipDate(deadline)}</b>，${siteCopy("member","overdue")}</p>` : "";
  if (!app) {
    return `<div class="apply-status"><span class="event-status closed">非申請期間</span><h2>${esc(r.semester)} 學期社員申請已結束</h2>
      <p>結果已經公布。</p></div>`;
  }
  if (app.expired || (pendingFinal && app.result==="member" && r.semesterFee>0 && user.feeStatus==="unpaid" && deadline && NOW()>=endOfDay(deadline))) {
    return '<div class="apply-status"><h2>繳費逾期申請失敗</h2><p>名額已釋出，本期為非社員，無法成為單堂社員。若已匯款請聯絡幹部。</p></div>';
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
    return `<div class="apply-status"><h2>${app.rank ? "候補第 "+Number(app.rank)+" 位" : "未中選"}</h2>
      <p>${app.rank ? siteCopy("member","waiting") : ""}未遞補者於定案後成為單堂社員。</p></div>`;
  }
  if (res === "single") {
    return `<div class="apply-status"><span class="event-status open">申請結果</span>
      <h2>你是 ${esc(r.semester)} 學期的單堂社員</h2>
      <p>${siteCopy("member","singleResult")}</p>
      <div style="margin-top:14px">${benefitsHTML("single")}</div></div>`;
  }
  return `<div class="apply-status"><span class="event-status closed">申請結果</span>
    <h2>很可惜，這次沒有錄取</h2>
    <p>${siteCopy("member","notChosen")}</p></div>`;
}

function membershipRulesHTML() {
  return `<ul class="membership-rules">${SiteContent.text("member","system").split("\n").map(line => {
      const colon = line.indexOf("：");
      return colon > 0
        ? `<li><strong>${esc(line.slice(0,colon))}</strong>${esc(line.slice(colon))}</li>`
        : `<li>${esc(line)}</li>`;
    }).join("")}</ul>`;
}

function membershipSystemHTML() {
  return `
    <h2 class="sub-h" id="system" style="margin-top:0">${siteCopy("member","title")}</h2>
    ${benefitsHTML()}`;
}

/* ---------- 頁面 ---------- */
let applicationTimer;
PAGES.membership = async function () {
  clearInterval(applicationTimer);
  if (!Store.live) Api.processRound?.();
  const r = currentRound();
  const user = currentUser();
  const staff = isStaff();
  const app = r && user && !staff ? await Api.myApplication(r.id) : null;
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
  if (form) {
    const toggle = $("#apply-toggle");
    toggle.onclick = () => {
      form.hidden = !form.hidden;
      toggle.setAttribute("aria-expanded", String(!form.hidden));
      toggle.textContent = form.hidden ? "立即申請" : "收合申請表";
      if (!form.hidden) {
        form.focus({preventScroll:true});
        toggle.scrollIntoView({block:"start"});
      }
    };
  }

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
    $("#fee-msg").innerHTML = `<b>${res.code==="overdue" ? "繳費期限已過，請重新整理查看申請結果。" : REG_MSG[res.code] || "送出失敗，請再試一次"}</b>`;
  });

  const old = $("#membership-staff");
  const fresh = old.cloneNode(false);
  old.replaceWith(fresh);
  $(".page-hero").hidden = staff;
  $("#membership-system").hidden = $("#membership-status").hidden = staff;
  if (staff) renderMembershipStaff(fresh, old, r);
};
