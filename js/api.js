/* =========================================================
   報名 API
   網頁只透過這裡報名。每個函式都對應 supabase/schema.sql 裡的同名資料庫函式，
   回傳的格式也一樣：{ ok, code, ... }
   預覽版：用瀏覽器裡的資料模擬（含網路延遲）；接上 Supabase 後改成 supabase.rpc(...) 即可。
   ========================================================= */

// 同一輪、同一帳號和同一學號才可匯入錄取名單。
function eligibleApplicants(roundId) {
  const users = new Map(Store.all("users").filter(u => u.role !== "staff" && u.sid)
    .map(u => [u.sid.toUpperCase(), u.id]));
  return new Set(Store.all("applications")
    .filter(a => a.roundId === roundId && a.userId && a.sid && users.get(a.sid.toUpperCase()) === a.userId)
    .map(a => a.sid.toUpperCase()));
}

function invalidApplicants(roundId, sids) {
  const applied = eligibleApplicants(roundId);
  return sids.filter(sid => !applied.has(sid.toUpperCase()));
}

function validPhone(phone) {
  const raw = (phone ?? "").trim();
  return !raw || (raw.length <= 30 && /^(?:09[0-9]{8}|\+8869[0-9]{8}|\+(?!886)[1-9][0-9]{7,14})$/.test(raw.replace(/[ ()-]/g, "")));
}

const Api = (function () {
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const delay = () => wait(250 + Math.random() * 450);
  const meRaw = () => { const id = currentUserId(); return id ? Store.get("users", id) : null; };
  const me = () => { const u = meRaw(); return u ? { ...u, role: effectiveRole(u) } : null; };  // 申請期間的生效身分
  // 匯款時間 "YYYY-MM-DD HH:MM"（24 小時制）：格式正確、日期存在、不能晚於現在
  const validTransfer = t => {
    const m = /^(\d{4})-(\d{2})-(\d{2}) ([01]\d|2[0-3]):([0-5]\d)$/.exec(t || "");
    if (!m) return false;
    const ms = Date.parse(t.replace(" ", "T") + ":00+08:00");
    return Number.isFinite(ms) && taipeiTime(ms).slice(0, 10) === t.slice(0, 10) && ms <= Date.now() + serverOffset;
  };
  const nowStr = () => NOW();
  const active = () => activeRegs();   // 會先取消逾期 24 小時的保留名額

  function eligible(c, p) {
    if (c.archived) return {ok:false,code:"archived"};
    if (p.role === "staff") return { ok: false, code: "staff_no_signup" };  // 幹部不報名、不佔名額
    if (!p.sid) return { ok: false, code: "profile_incomplete" };
    if (!hasSignup(c)) return { ok: false, code: "no_signup" };
    if (c.membersOnly && p.role === "general") return { ok: false, code: "members_only" };
    const at = openDate(c, tierIndex(p.role));
    if (!at || nowStr() < at) return { ok: false, code: "not_open", open_at: at };
    return null;
  }
  const queued = id => Store.all("waitlist").some(w => w.sessionId === id && w.status === "waiting");
  const kindOf = role => role === "general" ? "guest" : role;
  const findSession = id => { for (const c of allClasses()) { const s = c.sessions.find(x => x.id === id); if (s) return [c, s]; } return []; };

  return {
    // 正式版：supabase.rpc("server_now")，用來校正倒數計時
    async serverNow() { return new Date(); },

    // 正式版：supabase.rpc("seat_counts", { p_class })
    async seatCounts(classId) {
      await wait(120);
      const c = findClass(classId);
      return c ? c.sessions.map(s => ({ session_id: s.id, capacity: s.capacity, has_waitlist: queued(s.id), taken: active().filter(r => r.sessionId === s.id).length })) : [];
    },

    // 第一步：只選場次，保留名額。正式版：supabase.rpc("register_session", { p_session, p_request })
    async register(sessionId, requestId) {
      await delay();
      const p = me();
      if (!p) return { ok: false, code: "login_required" };
      const dup = Store.all("registrations").find(r => requestId && r.requestId === requestId);
      if (dup) return { ok: true, code: "duplicate_request", status: dup.status };
      const [c, s] = findSession(sessionId);
      if (!s) return { ok: false, code: "not_found" };
      const err = eligible(c, p); if (err) return err;
      if (s.date < today()) return { ok: false, code: "session_over" };
      if (c.mode === "lottery") return { ok: false, code: "use_lottery" };
      if (active().some(r => r.classId === c.id && r.userId === p.id)) return { ok: false, code: "already_registered" };
      if (queued(s.id)) return { ok: false, code: "waitlist_only" };
      const cnt = active().filter(r => r.sessionId === s.id).length;
      if (cnt >= s.capacity) {
        return { ok: false, code: "full", others: c.sessions.filter(x => x.id !== s.id && !queued(x.id) && x.date >= today()).map(x => ({ session_id: x.id, left: x.capacity - active().filter(r => r.sessionId === x.id).length })) };
      }
      const fee = feeFor(c, p.role);
      const r = Store.insert("registrations", { classId: c.id, sessionId: s.id, userId: p.id, name: p.name, sid: p.sid, dept: p.dept, email: p.email,
        kind: kindOf(p.role), friends: "", last5: "", status: "held", fee, group: "", requestId });
      Store.all("waitlist").filter(w => w.classId === c.id && w.userId === p.id && w.status === "waiting").forEach(w => { w.status = "left"; });
      Store.save();
      return { ok: true, code: "registered", status: r.status, fee, left: s.capacity - cnt - 1 };
    },

    async cancelHold(regId) {
      await delay();
      const p = me();
      const r = Store.get("registrations", regId);
      if (!p || !r || r.userId !== p.id) return { ok: false, code: "not_found" };
      if (r.status === "cancelled" && r.cancelReason === "user_cancelled") return { ok: true, code: "user_cancelled" };
      if (r.status !== "held") return { ok: false, code: "changed" };
      const code = holdExpired(r) ? "expired" : "user_cancelled";
      Store.update("registrations", r.id, { status: "cancelled", cancelReason: code });
      return { ok: true, code };
    },

    // 第二步：完成報名。正式版：supabase.rpc("complete_registration", { p_reg, p_friends, p_last5, p_transfer_at })
    async confirmPayment(r) {
      if (me()?.role !== "staff" || r.status !== "reviewing" || !(r.fee > 0)) return false;
      Store.update("registrations", r.id, { status: "confirmed" });
      return true;
    },
    async complete(regId, friends, last5, transferAt) {
      await delay();
      const p = me();
      if (!p) return { ok: false, code: "login_required" };
      const r = Store.get("registrations", regId);
      if (!r || r.userId !== p.id) return { ok: false, code: "not_found" };
      expireHolds();
      if (r.status === "cancelled") return { ok: false, code: r.cancelReason === "expired" ? "expired" : "cancelled" };
      if (r.status !== "held") return { ok: true, code: "already_done", status: r.status };
      if (r.fee > 0) {
        if (!/^[0-9]{5}$/.test(last5 || "")) return { ok: false, code: "last5_required" };
        if (!validTransfer(transferAt)) return { ok: false, code: "transfer_at_required" };
        if (transferAt < holdMinute(r)) return { ok: false, code: "before_hold" };
        Store.update("registrations", r.id, { friends: (friends || "").slice(0, 200), last5, transferAt, status: "reviewing", paidAt: new Date().toISOString() });
      } else {
        Store.update("registrations", r.id, { friends: (friends || "").slice(0, 200), status: "confirmed" });
      }
      return { ok: true, code: "completed", status: r.status };
    },

    // 正式版：supabase.rpc("join_waitlist", { p_session })
    async joinWaitlist(sessionId) {
      await delay();
      const p = me();
      if (!p) return { ok: false, code: "login_required" };
      const [c, s] = findSession(sessionId);
      const err = eligible(c, p); if (err) return err;
      if (active().some(r => r.classId === c.id && r.userId === p.id)) return { ok: false, code: "already_registered" };
      if (Store.all("waitlist").some(w => w.classId === c.id && w.userId === p.id && w.status === "waiting")) return { ok: false, code: "already_waiting" };
      if (s.date < today() || c.mode === "lottery") return { ok:false, code:"session_over" };
      if (!queued(s.id) && active().filter(r => r.sessionId === s.id).length < s.capacity) return { ok:false, code:"seat_available" };
      Store.insert("waitlist", { classId: c.id, sessionId: s.id, userId: p.id, status: "waiting" });
      return { ok: true, code: "waiting", position: Store.all("waitlist").filter(w => w.sessionId === s.id && w.status === "waiting").length };
    },

    // 正式版：supabase.rpc("lottery_enter", { p_session, p_request })
    async lotteryEnter(sessionId, requestId) {
      await delay();
      const p = me();
      if (!p) return { ok: false, code: "login_required" };
      const [c, s] = findSession(sessionId);
      if (!s) return { ok:false, code:"not_found" };
      if (c.archived) return {ok:false, code:"archived"};
      if (s.date < today()) return { ok:false, code:"session_over" };
      if (c.mode !== "lottery") return { ok: false, code: "not_lottery" };
      const err = eligible(c, p); if (err) return err;
      if (Store.all("lottery").some(e => e.classId === c.id && e.userId === p.id)) return { ok: false, code: "already_entered" };
      Store.insert("lottery", { classId: c.id, sessionId: s.id, userId: p.id, result: "pending", requestId });
      return { ok: true, code: "entered" };
    },

    /* ---------- 學期社員申請 ---------- */
    // 正式版：supabase.rpc("submit_application", { p_round, p_phone, p_answers })
    async submitApplication(roundId, phone, answers) {
      await delay();
      const p = meRaw();
      if (!p) return { ok: false, code: "login_required" };
      if (p.role === "staff") return { ok:false, code:"staff_no_signup" };
      if (!p.sid) return { ok: false, code: "profile_incomplete" };
      const r = currentRound();
      if (!r || r.id !== roundId) return { ok: false, code: "not_found" };
      if (!validPhone(phone)) return { ok: false, code: "invalid_phone" };
      const st = roundState(r);
      if (st === "before" || st === "none") return { ok: false, code: "not_open" };
      if (st !== "open") return { ok: false, code: "closed" };
      if (Store.all("applications").some(a => a.roundId === r.id && a.userId === p.id)) return { ok: false, code: "already_applied" };
      Store.insert("applications", { roundId: r.id, userId: p.id, name: p.name, sid: p.sid, dept: p.dept, email: p.email, phone: (phone || "").slice(0, 30), answers: answers || {}, result: null });
      return { ok: true, code: "applied" };
    },
    // 正式版：supabase.rpc("my_application", { p_round })（公布前不會回傳結果）
    async myApplication(roundId) {
      const p = meRaw(), r = currentRound();
      const a = p && Store.all("applications").find(x => x.roundId === roundId && x.userId === p.id);
      // 公布後、定案前：結果看目前的名單（幹部手動遞補或移出會立刻反映）
      const d = p && isReconciling(r) && r.id === roundId && Store.all("decisions").find(x => x.roundId === roundId && x.sid.toUpperCase() === String(p.sid || "").toUpperCase());
      if (!a && !d) return null;
      const result = r && r.published ? (isReconciling(r) ? (d ? d.decision : "none") : (a.result || "none")) : null;
      return { id: a ? a.id : null, created_at: a ? a.createdAt : null, result, demoted: !!(d && d.demoted) };
    },
    // 正式版：supabase.rpc("submit_semester_fee", { p_last5, p_transfer_at })
    async submitSemesterFee(last5, transferAt) {
      await delay();
      const p = meRaw();
      if (!p) return { ok: false, code: "login_required" };
      const r = currentRound();
      const chosen = isReconciling(r) && Store.all("decisions").some(d => d.roundId === r.id && d.decision === "member" && d.sid.toUpperCase() === String(p.sid || "").toUpperCase());
      if (!chosen && effectiveRole(p) !== "member") return { ok: false, code: "not_member" };
      if (!/^[0-9]{5}$/.test(last5 || "")) return { ok: false, code: "last5_required" };
      if (!validTransfer(transferAt)) return { ok: false, code: "transfer_at_required" };
      if (p.feeStatus === "paid") return { ok: true, code: "already_paid" };
      Store.update("users", p.id, { feeLast5: last5, feeTransferAt: transferAt, feeStatus: "reviewing" });
      return { ok: true, code: "submitted" };
    },
    // 幹部：公布結果 → 進入社費對帳，身分組先不動。正式版：supabase.rpc("staff_publish_results", { p_round })
    async staffPublish(roundId) {
      await wait(300);
      const r = currentRound();
      const d = Store.all("decisions").filter(x => x.roundId === roundId);
      if (!r || r.id !== roundId || r.published) return { ok:false, code:"already_published" };
      if (roundState(r) !== "closed") return { ok:false, code:"still_open" };
      if (!d.some(x => x.decision === "member")) return { ok:false, code:"empty" };
      if (invalidApplicants(roundId,d.map(x=>x.sid)).length) return { ok:false, code:"not_applied" };
      const listed = new Set(d.map(x => x.sid.toUpperCase()));
      for (const sid of eligibleApplicants(roundId)) {
        if (listed.has(sid)) continue;
        const entry = {id:`d-${roundId}-${sid}`, roundId, sid, decision:"single"};
        Store.all("decisions").push(entry);
        d.push(entry);
        listed.add(sid);
      }
      Store.all("users").filter(u => u.role !== "staff" && listed.has(String(u.sid || "").toUpperCase()))
        .forEach(u => { u.feePaid = false; u.feeStatus = "unpaid"; u.feeLast5 = ""; u.feeTransferAt = ""; });
      Store.setSetting("apply", { ...r, published: true, finalized: false, publishedAt: new Date().toISOString() });
      return { ok: true, member: d.filter(x => x.decision === "member").length, single: d.filter(x => x.decision === "single").length };
    },
    // 幹部：對帳期間手動移出中選名單（single）或從候補遞補（member）
    async staffSetDecision(roundId, sid, decision) {
      const r = currentRound();
      if (!isReconciling(r) || r.id !== roundId) return { ok: false, code: "not_reconciling" };
      const d = Store.all("decisions").find(x => x.roundId === roundId && x.sid === sid);
      const u = Store.all("users").find(x => String(x.sid || "").toUpperCase() === sid);
      if (!d || !u) return { ok: false, code: "not_found" };
      if (decision === "single" && u.feeStatus === "paid") return { ok: false, code: "already_paid" };
      if (decision === "member" && r.feeDue && r.feeDue < today()) return { ok:false, code:"overdue" };
      if (decision === "member" && d.decision !== "single") return { ok:false, code:"not_waiting" };
      d.promoted = decision === "member" && d.decision === "single";
      d.offerRequested = d.promoted;
      d.demoted = decision === "single";
      d.decision = decision;
      if (decision === "member") { u.feePaid = false; u.feeStatus = "unpaid"; u.feeLast5 = ""; u.feeTransferAt = ""; }
      Store.save();
      return { ok: true };
    },
    // 幹部：結束對帳 → 儲存本學期最終學期社員名單、更新身分組。正式版：supabase.rpc("staff_finalize_round", { p_round })
    async staffFinalize(roundId) {
      await wait(300);
      const r = currentRound();
      if (!isReconciling(r) || r.id !== roundId) return { ok: false, code: "not_reconciling" };
      const d = Store.all("decisions").filter(x => x.roundId === roundId);
      const dec = sid => (d.find(x => x.sid.toUpperCase() === String(sid || "").toUpperCase()) || {}).decision;
      const chosen = Store.all("users").filter(u => u.role !== "staff" && dec(u.sid) === "member");
      if (!chosen.length) return { ok: false, code: "empty" };
      if (chosen.some(u => u.feeStatus !== "paid")) return { ok: false, code: "unpaid" };
      Store.all("applications").filter(a => a.roundId === roundId).forEach(a => { a.result = dec(a.sid) || "none"; });
      Store.all("users").filter(u => u.role !== "staff").forEach(u => {
        u.role = dec(u.sid) || "general";
        if (u.role !== "member") { u.feePaid = false; u.feeStatus = "unpaid"; u.feeLast5 = ""; u.feeTransferAt = ""; }
      });
      const finalMembers = chosen.map(u => ({ id: u.id, sid: u.sid, name: u.name, dept: u.dept, email: u.email }));
      Store.setSetting("apply", { ...r, finalized: true, finalizedAt: new Date().toISOString(), finalMembers });
      return { ok: true, member: finalMembers.length };
    },

    /* ---------- 幹部 ---------- */
    // 正式版：supabase.rpc("staff_promote_waitlist", { p_session, p_waitlist })
    async staffPromote(sessionId, waitlistId) {
      await wait(200);
      const [c, s] = findSession(sessionId);
      if (!s) return { ok:false, code:"not_found" };
      if (s.date < today()) return { ok:false, code:"session_over" };
      if (active().filter(r => r.sessionId === s.id).length >= s.capacity) return { ok: false, code: "full" };
      if (me()?.role !== "staff") return { ok:false, code:"forbidden" };
      const w = Store.all("waitlist").find(x => x.id === waitlistId && x.sessionId === s.id && x.classId === c.id && x.status === "waiting");
      const person = w && Store.get("users", w.userId);
      if (!person) return { ok: false, code: "not_waiting" };
      if (active().some(r => r.classId === c.id && r.userId === person.id)) return { ok:false, code:"already_registered" };
      const u = { ...person, role: effectiveRole(person) };
      const fee = feeFor(c, u.role);
      Store.insert("registrations", { classId: c.id, sessionId: s.id, userId: u.id, name: u.name, sid: u.sid, dept: u.dept, email: u.email,
        kind: kindOf(u.role), friends: "", last5: "", status: "held", fee, group: "" });
      w.status = "promoted"; Store.save();
      return { ok: true, code: "promoted", name: u.name };
    },

    // 正式版：supabase.rpc("staff_run_lottery", { p_class })
    async staffRunLottery(classId) {
      await wait(300);
      const c = findClass(classId);
      if (c.archived) return {ok:false,code:"archived"};
      let won = 0, lost = 0;
      openSessions(c).forEach(s => {
        let cnt = active().filter(r => r.sessionId === s.id).length;
        Store.all("lottery").filter(e => e.sessionId === s.id && e.result === "pending")
          .map(e => { const u0 = Store.get("users", e.userId); return { e, u: u0 && { ...u0, role: effectiveRole(u0) }, k: Math.random() }; }).filter(x => x.u)
          .sort((a, b) => tierIndex(a.u.role) - tierIndex(b.u.role) || a.k - b.k)
          .forEach(({ e, u }) => {
            if (cnt < s.capacity) {
              const fee = feeFor(c, u.role);
              Store.insert("registrations", { classId: c.id, sessionId: s.id, userId: u.id, name: u.name, sid: u.sid, dept: u.dept, email: u.email,
                kind: kindOf(u.role), friends: "", last5: "", status: "held", fee, group: "" });
              e.result = "won"; cnt++; won++;
            } else { e.result = "lost"; lost++; }
          });
      });
      Store.save();
      return { ok: true, won, lost };
    },
  };
})();
