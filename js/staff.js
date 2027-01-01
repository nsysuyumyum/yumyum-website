/* =========================================================
   幹部編輯功能
   以幹部身分瀏覽時，每一頁都會出現編輯按鈕，直接在該頁修改：
     公告 NEWS／社課 EVENT（含場次、參與名單、匯款、分組）／活動相簿 GALLERY
     食譜 RECIPE／關於我們 ABOUT（成為社員 MEMBERSHIP 的幹部功能在 js/membership.js）
   社員名單、社員申請、學期社費在「社員管理」頁（members.html，從 Profile 進入）。
   每個名單都能匯出 Excel 或複製貼到 Google 試算表。
   ========================================================= */

// 活動與社員申請共用學期選單，篩選值仍由原本的 select 管理。
function styleTermMenu(select, caption = "") {
  if (!("showPopover" in HTMLElement.prototype)) return;
  const toggle = document.createElement("button");
  toggle.type="button";
  toggle.className="term-toggle";
  toggle.setAttribute("aria-haspopup","listbox");
  toggle.setAttribute("aria-expanded","false");
  const list = document.createElement("div");
  list.id = select.hasAttribute("data-term") ? "member-terms" : "event-terms";
  list.popover="auto";
  list.className="term-list";
  list.setAttribute("role","listbox");
  list.setAttribute("aria-label",select.getAttribute("aria-label"));
  toggle.setAttribute("aria-controls",list.id);
  const items = Array.from(select.options, option=>{
    const button=document.createElement("button");
    button.type="button";
    button.tabIndex=-1;
    button.setAttribute("role","option");
    button.textContent=option.textContent;
    button.onclick=()=>{
      list.hidePopover();
      toggle.focus({preventScroll:true});
      if (select.value===option.value) return;
      select.value=option.value;
      select.dispatchEvent(new Event("change",{bubbles:true}));
    };
    list.append(button);
    return button;
  });
  if (!items.length) return;
  const sync=()=>{
    const selected = select.selectedOptions[0]?.textContent || "選擇學期";
    toggle.textContent=caption || selected;
    toggle.setAttribute("aria-label",(caption || select.getAttribute("aria-label"))+"，"+selected);
    items.forEach((btn,i)=>btn.setAttribute("aria-selected",String(i===select.selectedIndex)));
  };
  select.addEventListener("change",sync);
  select.after(toggle,list);
  select.hidden=true;
  sync();
  function position() {
    const r=toggle.getBoundingClientRect();
    list.style.minWidth=Math.min(innerWidth-24,Math.max(188,r.width))+"px";
    const below=innerHeight-r.bottom-18, above=r.top-18;
    const up=below<Math.min(list.scrollHeight,300) && above>below;
    list.style.maxHeight=Math.min(300,Math.max(above,below))+"px";
    list.style.left=Math.max(12,Math.min(r.left,innerWidth-list.offsetWidth-12))+"px";
    list.style.top=(up ? r.top-list.offsetHeight-6 : r.bottom+6)+"px";
  }
  const reposition=e=>{ if (!list.contains(e.target)) position(); };
  function open() {
    if (list.matches(":popover-open")) return;
    list.showPopover({source:toggle});
    toggle.setAttribute("aria-expanded","true");
    position();
    const selected=items[select.selectedIndex] || items[0];
    selected.focus({preventScroll:true});
    list.scrollTop=selected.offsetTop-(list.clientHeight-selected.offsetHeight)/2;
    window.addEventListener("resize",position);
    document.addEventListener("scroll",reposition,true);
  }
  list.addEventListener("beforetoggle",e=>{
    if(e.newState!=="closed") return;
    toggle.setAttribute("aria-expanded","false");
    window.removeEventListener("resize",position);
    document.removeEventListener("scroll",reposition,true);
  });
  toggle.popoverTargetElement=list;
  toggle.onclick=e=>{ e.preventDefault(); list.matches(":popover-open") ? list.hidePopover() : open(); };
  toggle.onkeydown=e=>{
    if (["ArrowDown","ArrowUp"].includes(e.key)) { e.preventDefault(); open(); }
  };
  list.onkeydown=e=>{
    if (e.key==="Escape" || e.key==="Tab") {
      list.hidePopover();
      toggle.focus({preventScroll:true});
      return;
    }
    const i=items.indexOf(e.target);
    const next={ArrowDown:Math.min(i+1,items.length-1),ArrowUp:Math.max(0,i-1),Home:0,End:items.length-1}[e.key];
    if (Number.isInteger(next)) { e.preventDefault(); items[next].focus(); }
  };
}

const ROLE_OPTS = [["staff", "幹部"], ["member", "學期社員"], ["single", "單堂社員"], ["general", "非社員"]];
const KIND_OPTS = [["member", "學期社員"], ["single", "單堂社員"], ["guest", "非社員"], ["reserved", "內定"]];
const STATUS_OPTS = [["held", "保留名額・待完成"], ["reviewing", "已匯款・待對帳"], ["confirmed", "報名成功"], ["cancelled", "已取消"]];
const ART_OPTS = [["cupcake", "杯子蛋糕"], ["cookie", "餅乾"], ["puff", "泡芙"], ["tiramisu", "提拉米蘇"], ["tart", "水果塔"], ["eggtart", "蛋塔"], ["basque", "巴斯克"], ["brownie", "布朗尼"], ["ball", "巧克力球"], ["whisk", "打蛋器"]];
const TONE_OPTS = [["t-cream", "奶油色"], ["t-choco", "巧克力"], ["t-caramel", "焦糖"], ["t-lemon", "檸檬"], ["t-pistachio", "開心果"]];
const optLabel = (opts, v) => (opts.find(o => o[0] === v) || [, v])[1];
const sessLabel = s => [fmtDate(s.date), s.time, s.place].filter(Boolean).join(" · ");
const dotDate = iso => String(iso || "").replace(/-/g, ".");
const isoDate = dot => String(dot || "").replace(/\./g, "-");

/* ---------- 小工具 ---------- */
function storageOk() { if (Store.save()) return true; toast("儲存失敗：瀏覽器空間不足（預覽版限制，正式版會存在雲端），請少放幾張圖"); return false; }
function alertBox(lines) { toast(lines.join("；")); }
function saved() { toast(Store.save() ? "已儲存" : "儲存失敗：瀏覽器空間不足（預覽版限制，正式版會存在雲端）"); }

function saveBlob(blob, filename) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = filename;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function exportRows(cols, rows) { return [cols.map(c => c.label), ...rows.map(r => cols.map(c => c.multiline ? plainArticle(c.text(r)) : (c.text ? c.text(r) : r[c.key]) ?? ""))]; }
// Excel 匯出用的函式庫很大（約 200 KB），按下匯出時才下載；下載失敗就改匯出 CSV
const XLSX_SRC = "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js";
let xlsxLoading = null;
function loadXlsx() {
  if (window.XLSX) return Promise.resolve();
  return xlsxLoading || (xlsxLoading = new Promise(ok => {
    const s = document.createElement("script");
    s.integrity = "sha384-vtjasyidUo0kW94K5MXDXntzOJpQgBKXmE7e2Ga4LG0skTTLeBi97eFAXsqewJjw";
    s.crossOrigin = "anonymous";
    s.src = XLSX_SRC; s.onload = ok; s.onerror = () => { xlsxLoading = null; ok(); };
    document.head.appendChild(s);
  }));
}
async function downloadSheet(filename, cols, rows) {
  const data = exportRows(cols, rows);
  await loadXlsx();
  try {
    if (window.XLSX) {
      const ws = XLSX.utils.aoa_to_sheet(data), wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "工作表1");
      XLSX.writeFile(wb, `${filename}.xlsx`);
      return;
    }
    const csv = "﻿" + data.map(r => r.map(v => `"${sheetText(v).replace(/"/g, '""')}"`).join(",")).join("\r\n");
    saveBlob(new Blob([csv], { type: "text/csv;charset=utf-8" }), `${filename}.csv`);
  } catch { toast("這裡無法下載檔案，請改用「複製」貼到試算表"); }
}
async function copySheet(cols, rows) {
  const tsv = exportRows(cols, rows).map(sheetLine).join("\n");
  try { await navigator.clipboard.writeText(tsv); toast(`已複製 ${rows.length} 筆，可以直接貼到 Google 試算表或 Excel`); }
  catch { toast("無法自動複製，請改用匯出"); }
}
const exportButtons = id => `<button class="btn-sm" data-copy="${id}" type="button">📋 複製</button><button class="btn-sm dark" data-export="${id}" type="button">⬇ 匯出 Excel</button>`;

/* ---------- 可編輯表格 ---------- */
// col: { key, label, type: text|select|check|view|date|number, options, width, text(row), html(row), locked(row) → 回傳提示文字時這格不能改 }
// opts.canDelete(row) 回傳 false 時刪除鈕變灰、不能按，滑鼠移上去顯示 opts.deleteHint（文字，或 row => 文字）
function editableTable(table, cols, rows, opts = {}) {
  if (!rows.length) return `<p class="empty">${opts.empty || "沒有資料"}</p>`;
  const cell = (c, r) => {
    const v = r[c.key] ?? "";
    if (c.readOnly?.(r)) return esc(c.text(r));
    if (c.html) return c.html(r);
    const lock = c.locked && c.locked(r);
    if (c.type === "select") return `<select data-k="${c.key}" ${lock ? `disabled title="${esc(lock)}"` : ""}>${c.options.map(([o, l]) => `<option value="${esc(o)}" ${o === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
    if (c.type === "check") return `<input type="checkbox" data-k="${c.key}" ${v ? "checked" : ""} aria-label="${esc(c.label)}">`;
    if (c.type === "view") {
      const text = esc(c.text ? c.text(r) : v);
      return c.multiline ? `<div class="answer-text">${articleHTML(c.text(r))}</div>` : text;
    }
    const type = c.type === "date" || c.type === "number" ? c.type : "text";
    return `<input type="${type}" data-k="${c.key}" value="${esc(v)}" ${c.width ? `style="width:${c.width}"` : ""} aria-label="${esc(c.label)}">`;
  };
  return `<div class="scroll"><table class="admin-table${cols[0]?.key === "name" ? " name-first" : ""}" data-table="${table}">
    <thead><tr>${cols.map(c => `<th>${esc(c.label)}</th>`).join("")}${opts.noDelete ? "" : "<th></th>"}</tr></thead>
    <tbody>${rows.map(r => `<tr data-id="${esc(r.id)}" class="${opts.rowClass ? opts.rowClass(r) : ""}">${cols.map(c => `<td>${cell(c, r)}</td>`).join("")}${opts.noDelete ? "" : !opts.canDelete || opts.canDelete(r) ? `<td><button class="icon-btn" data-del title="刪除" type="button">✕</button></td>`
      : (h => `<td><button class="icon-btn" data-del disabled title="${esc(h)}" aria-label="${esc(h)}" type="button">✕</button></td>`)((typeof opts.deleteHint === "function" ? opts.deleteHint(r) : opts.deleteHint) || "不能刪除")}</tr>`).join("")}</tbody>
  </table></div>`;
}
// 表格編輯：onEdit(table, id, key, value) 回傳 false 表示自己處理；回傳文字表示不接受這個值（顯示那段文字、改回原本的值）
// onDelete(table, id) 回傳 false 表示自己處理；回傳文字表示不能刪，顯示那段文字、什麼都不刪
function bindTables(root, { onEdit, onDelete, after } = {}) {
  root.addEventListener("change", e => {
    const el = e.target, tr = el.closest("tr[data-id]"), tb = el.closest("table[data-table]");
    if (!tr || !tb || !el.dataset.k) return;
    let val = el.type === "checkbox" ? el.checked : el.value;
    if (el.type === "number") {
      if (!val || !Number.isInteger(+val) || +val < 0 || +val > 2147483647) {
        el.value = el.defaultValue; toast("請填寫非負整數"); return;
      }
      val = +val;
    }
    if (["name","title","dept"].includes(el.dataset.k) && !String(val).trim() && (tb.dataset.table === "users" || el.dataset.k !== "dept")) {
      el.value = el.defaultValue; toast("請勿只填空白"); return;
    }
    if (el.dataset.k === "sid" && val && !/^[A-Z]\d{9}$/.test(val)) {
      el.value = el.defaultValue; toast("學號格式錯誤"); return;
    }
    const res = onEdit ? onEdit(tb.dataset.table, tr.dataset.id, el.dataset.k, val) : true;
    if (typeof res === "string") {
      const row = Store.all(tb.dataset.table)?.find(x => String(x.id) === tr.dataset.id), old = row ? row[el.dataset.k] : el.defaultValue;
      if (el.type === "checkbox") el.checked = !!old; else el.value = old ?? "";
      toast(res); return;
    }
    if (res !== false) Store.update(tb.dataset.table, tr.dataset.id, { [el.dataset.k]: val });
    if (el.tagName === "INPUT") el.defaultValue = el.value;
    toast("已儲存");
    after && after(el.dataset.k);
  });
  root.addEventListener("click", async e => {
    const b = e.target.closest("[data-del]");
    if (!b) return;
    const tr = b.closest("tr[data-id]"), tb = b.closest("table[data-table]");
    const record = Store.all(tb.dataset.table)?.find(x => String(x.id) === tr.dataset.id);
    const label = record?.name || record?.title || tr.querySelector("input")?.value || "這筆資料";
    if (!await confirmAction("永久刪除", "確認刪除", `確定刪除「${label}」？刪除後無法復原。`, true) || !tr.isConnected) return;
    if (tb.dataset.table === "registrations" && (!await Store.flush() || !tr.isConnected)) return;
    const res = onDelete ? onDelete(tb.dataset.table, tr.dataset.id) : true;
    if (typeof res === "string") { toast(res); return; }
    if (res !== false) Store.remove(tb.dataset.table, tr.dataset.id);
    b.disabled = true;
    if (!await Store.flush()) { b.disabled = false; return; }
    toast("已刪除");
    after && after("delete");
  });
}

/* ---------- 編輯視窗 ---------- */
// fields: [{ key, label, type: text|textarea|date|number|select|check, options, hint, rows, required }]
function openEditor({ title, fields, value = {}, onSave, onDelete, saveLabel = "儲存", inlineHost, onCancel }) {
  value = { ...value };
  fields.forEach(f => { if (f.type === "datetime-local" && value[f.key] && value[f.key].length === 10) value[f.key] += "T00:00"; });
  const wrap = inlineHost || document.createElement("div");
  if (!inlineHost) wrap.className = "modal";
  const input = f => {
    const v = value[f.key] ?? "";
    if (f.type === "questions") return '<div class="question-tools"></div>';
    if (f.type === "albumAccess") {
      const locked = !!value.photos?.length;
      return `<select name="albumScope" aria-label="可見範圍" ${locked ? "disabled" : ""}>
        <option value="public">完全公開</option>
        <option value="activity" ${value.membersOnly ? "selected" : ""}>指定活動參與者及幹部</option></select>
        ${locked ? '<span class="form-hint">公開與限定照片分開儲存。若要切換，請另建相簿。</span>' : ""}
        <div data-activity><label for="album-event">選擇活動</label><select id="album-event" name="classId" required>
        <option value="">請選擇社課或活動</option>${allClasses().map(c =>
          `<option value="${esc(c.id)}" ${c.id === value.classId ? "selected" : ""}>${esc(c.title)} ${esc(firstDate(c) || "")}</option>`).join("")}</select>
        <span class="form-hint">僅限報名已確認的參與者及幹部查看。</span></div>`;
    }
    if (f.type === "payers") return `<div class="payer-options" role="group" aria-label="收費對象">${TIERS.map(({role,label,pay}) =>
      `<label class="check-line"><input type="checkbox" name="${role}Pays" ${(value[role+"Pays"] ?? pay) ? "checked" : ""}>${label}</label>`).join("")}</div>`;
    if (f.type === "sessions") return '<div class="schedule-editor"><div data-slots></div><button class="btn-sm" type="button" data-more-slot>＋ 新增時間與地點</button></div>';
    if (f.type === "textarea") return `<textarea name="${f.key}" rows="${f.rows || 5}" ${f.required ? "required" : ""}>\n${esc(v)}</textarea>`;
    if (f.type === "select") return `<select name="${f.key}">${f.options.map(([o, l]) => `<option value="${esc(o)}" ${o === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
    if (f.type === "check") return `<label class="check-line"><input type="checkbox" name="${f.key}" ${v ? "checked" : ""}> ${esc(f.checkLabel || "")}</label>`;
    if (f.type === "media") return `<div class="media-field" data-media="${f.key}"></div>`;
    return `<input type="${f.type || "text"}" name="${f.key}" value="${esc(v)}" ${f.required ? "required" : ""} ${f.type==="number" ? 'min="0" max="2147483647" step="1"' : ""}>`;
  };
  const formHTML = `<form aria-label="${esc(title)}">
      ${fields.map(f => `<div class="form-row"><label>${esc(f.label)}${f.required ? '<span class="req">*</span>' : ""}</label>${input(f)}${f.hint ? `<span class="form-hint">${esc(f.hint)}</span>` : ""}</div>`).join("")}
      <div class="modal-actions">
        ${onDelete ? `<button class="btn-sm danger-btn" data-delete type="button">刪除</button>` : ""}
        <span class="spacer"></span>
        <button class="btn-sm" data-close type="button">取消</button>
        <button class="btn-sm dark" type="submit">${esc(saveLabel)}</button>
      </div>
    </form>`;
  if (inlineHost) wrap.insertAdjacentHTML("beforeend", formHTML);
  else wrap.innerHTML = `<div class="modal-box" role="dialog" aria-label="${esc(title)}">
    <div class="modal-head"><h3>${esc(title)}</h3><button class="icon-btn" data-close type="button" aria-label="關閉">✕</button></div>
    ${formHTML}</div>`;
  wrap.querySelectorAll('textarea').forEach(addRichEditor);
  const tools = wrap.querySelector(".question-tools");
  const readQuestions = tools && questionTools(tools, value);
  const draft=formDraft(wrap.querySelector("form"),["editor",location.pathname,title,value.id || "new"]);
  const close = () => wrap.remove();
  wrap.addEventListener("click", async e => {
    if ((!inlineHost && e.target === wrap) || e.target.closest("[data-close]")) {
      if (wrap.dataset.saving) return;
      if (!wrap.querySelector("[data-dirty]") || await confirmAction("放棄未儲存的修改", "放棄修改", "變更尚未儲存，確定放棄修改？", true)) {
        close();
        onCancel?.();
      }
    }
    const d = e.target.closest("[data-delete]");
    if (d) {
      const affected = value.sessions ? Store.all("registrations").filter(x => x.classId === value.id).length + Store.all("waitlist").filter(x => x.classId === value.id).length : 0;
      if (!await confirmAction("永久刪除", "確認刪除", `確定刪除「${value.title || title}」${value.sessions ? `（關聯報名及候補共 ${affected} 筆）` : ""}？刪除後無法復原。`, true)) return;
      onDelete(); draft?.clear(); close();
    }
  });
  const mediaState = {};
  const scope = wrap.querySelector('[name="albumScope"]');
  if (scope) {
    const form = scope.form.elements;
    const syncScope = () => {
      const restricted = scope.value === "activity";
      wrap.querySelector("[data-activity]").hidden = form.classId.disabled = !restricted;
      form.link.closest(".form-row").hidden = form.link.disabled = restricted;
    };
    scope.addEventListener("change", syncScope);
    syncScope();
  }
  const slots = wrap.querySelector("[data-slots]");
  const readSlots = slots && setupSlots(slots, value.sessions || []);
  fields.filter(f => f.type === "media").forEach(f => {
    mediaState[f.key] = (value[f.key] || []).slice();
    mediaWidget(wrap.querySelector(`[data-media="${f.key}"]`), mediaState[f.key], f.frame || "card", { pdfOnly: f.pdfOnly });
  });
  wrap.querySelector("form").addEventListener("submit", async e => {
    e.preventDefault();
    for (const el of e.target.querySelectorAll("input[required][type=text],textarea[required]")) el.value = el.value.trim();
    if (!e.target.reportValidity()) return;
    if (wrap.querySelector(".media-field.busy")) { toast("檔案還在處理中，請稍等"); return; }
    const out = {};
    if (readQuestions && !(out.questions = readQuestions())) return;
    if (readSlots) {
      out.sessions = readSlots();
      if (!out.sessions) return;
    }
    fields.forEach(f => {
      if (f.type === "albumAccess") {
        out.membersOnly = scope.value === "activity";
        out.classId = out.membersOnly ? e.target.elements.classId.value : null;
        return;
      }
      if (f.type === "payers") {
        for (const key of ["memberPays","singlePays","generalPays"]) out[key] = e.target.elements[key].checked;
        return;
      }
      if (f.type === "sessions" || f.type === "questions") return;
      if (f.type === "media") { out[f.key] = mediaState[f.key]; return; }
      const el = e.target.elements[f.key];
      out[f.key] = f.type === "check" ? el.checked : f.type === "number" ? +el.value : f.type === "textarea" ? el.value : el.value.trim();
    });
    for (const f of fields) {
      if (f.required && f.pdfOnly && !Media.hasRecipePdf(out[f.key])) return toast(`請上傳${f.label}`);
    }
    if (scope && out.membersOnly) out.link = "";
    if (out.openAt && out.closeAt <= out.openAt) return toast("截止時間必須晚於開放時間");
    if (out.publishAt && out.publishAt < out.closeAt) return toast("公布時間不能早於截止時間");
    if (out.feeDue && out.feeDue <= (out.publishAt || out.closeAt)) return toast("繳費期限須晚於公布或截止時間");
    if (out.singleOpen < out.memberOpen || (out.publicOpen && out.publicOpen < out.singleOpen)) return toast("請依學期社員、單堂社員、非社員的順序開放報名");
    if (value.id && out.sessions && value.sessions) {
      const active = activeRegs().filter(x => x.classId === value.id);
      for (const session of value.sessions) {
        const count = active.filter(x => x.sessionId === session.id).length;
        if (count > (out.sessions.find(x => x.id === session.id)?.capacity ?? 0)) return toast(`這個場次已有 ${count} 人，不能移除或將名額調得更低`);
      }
    }
    // 先完成寫入並移除這份表單，才執行跳頁，保留其他未送出的編輯提醒。
    if (wrap.dataset.saving) return;
    wrap.dataset.saving = "1";
    try {
      const afterSave = await onSave(out);
      if (afterSave === false || !await Store.flush()) return;
      draft?.clear();
      close();
      if (typeof afterSave === "function") await afterSave();
    } finally {
      delete wrap.dataset.saving;
    }
  });
  if (inlineHost) return wrap;
  document.body.appendChild(wrap);
  const first = wrap.querySelector("input:not([type=checkbox]),textarea:not(.rich-source),.rich-edit");
  first && first.focus();
  return wrap;
}

/* ---------- 上傳區（拖放或點選，自動轉換並預覽在網站框架裡的樣子） ---------- */
function mediaWidget(el, list, frameName, opts = {}) {
  const pdfOnly = !!opts.pdfOnly;  // 食譜：只收 PDF
  const isPdf = f => f.type === "application/pdf" || /\.pdf$/i.test(f.name);
  const draw = () => {
    el.innerHTML = `
      <label class="dropzone">
        <input type="file" accept="${pdfOnly ? "application/pdf,.pdf" : Media.ACCEPT}" multiple hidden>
        <strong>＋ 拖放或點這裡上傳${pdfOnly ? " PDF" : ""}</strong>
        <span>${pdfOnly ? "只能上傳 PDF，每一頁會轉成圖片顯示在網站上" : "PNG、JPEG、PDF 都可以，會自動縮放成網站用的尺寸；PDF 每一頁會轉成圖片"}</span>
      </label>
      <div class="media-status" role="status"></div>
      ${list.length ? `<div class="media-thumbs">${list.map((m, i) => `
        <div class="media-thumb" data-i="${i}">
          ${Media.frame(m, frameName)}
          <div class="media-thumb-bar">${pdfOnly ? "" : i === 0 ? `<span class="cover-tag">封面</span>` : `<button type="button" class="icon-btn" data-first title="設為封面">★</button>`}
            <span class="media-name">${m.pdf ? `${esc(m.pdf.name)} p.${esc(m.pdf.page)}` : esc(m.name || "")}</span>
            <button type="button" class="icon-btn" data-rm title="移除">✕</button></div>
        </div>`).join("")}</div>
        <p class="form-hint">${pdfOnly ? "上面是 PDF 每一頁的預覽，會依序顯示在食譜頁。" : "第一張會當作封面，上面的縮圖就是放進網站框架後的樣子（比例差太多會完整顯示並補模糊背景）。"}</p>` : ""}`;
    const input = el.querySelector("input[type=file]");
    input.addEventListener("change", () => add([...input.files]));
  };
  const add = async files => {
    const rejected = pdfOnly ? files.filter(f => !isPdf(f)).map(f => `${f.name}：這裡只能上傳 PDF`) : [];
    if (pdfOnly) files = files.filter(isPdf);
    if (!files.length) { if (rejected.length) el.querySelector(".media-status").innerHTML = rejected.map(esc).join("<br>"); return; }
    el.classList.add("busy");
    const status = el.querySelector(".media-status");
    const { items, errors } = await Media.fromFiles(files, msg => { status.textContent = msg; });
    list.push(...items);
    el.classList.remove("busy");
    draw();
    const msgs = [...rejected, ...errors];
    if (items.length) {
      const kb = Math.ceil(items.reduce((sum,m)=>sum + (m.src.split(",")[1]?.length || 0)*0.75,0)/1024);
      msgs.push(`已處理 ${items.length} 張，圖片合計約 ${kb} KB`);
    }
    if (msgs.length) el.querySelector(".media-status").innerHTML = msgs.map(esc).join("<br>");
  };
  el.addEventListener("click", e => {
    const t = e.target.closest(".media-thumb");
    if (!t) return;
    const i = +t.dataset.i;
    if (e.target.closest("[data-rm]")) { list.splice(i, 1); draw(); }
    if (e.target.closest("[data-first]")) { list.unshift(...list.splice(i, 1)); draw(); }
  });
  el.addEventListener("dragover", e => { e.preventDefault(); el.classList.add("drag"); });
  el.addEventListener("dragleave", () => el.classList.remove("drag"));
  el.addEventListener("drop", e => { e.preventDefault(); el.classList.remove("drag"); add([...e.dataTransfer.files]); });
  draw();
}

function staffBar(html, where, position = "beforebegin") {
  const target = typeof where === "string" ? $(where) : where;
  if (!target) return;
  target.insertAdjacentHTML(position, `<div class="staff-bar">${html}</div>`);
}
// 正式版要等資料送回資料庫才重新整理／換頁；儲存失敗就留在原頁（錯誤訊息由 Backend 顯示）
const reload = async () => { if (await Store.flush()) location.reload(); };
const go = async href => { if (await Store.flush()) location.href = href; };

/* =========================================================
   各頁的編輯功能
   ========================================================= */
const NEWS_FIELDS = [
  { key: "date", label: "日期", type: "date", required: true },
  { key: "type", label: "分類", type: "select", options: Object.entries(NEWS_TYPE) },
  { key: "title", label: "標題", required: true },
  { key: "body", label: "內容", type: "textarea", rows: 8 },
  { key: "media", label: "海報、圖片或 PDF", type: "media" },
];
const BLOG_FIELDS = [
  { key: "date", label: "日期", type: "date", required: true },
  { key: "author", label: "作者", required: true },
  { key: "title", label: "標題", required: true },
  { key: "body", label: "內容", type: "textarea", rows: 10 },
  { key: "media", label: "照片或檔案（第一張當封面）", type: "media" },
  { key: "art", label: "沒有照片時的插圖", type: "select", options: ART_OPTS },
  { key: "tone", label: "封面顏色", type: "select", options: TONE_OPTS },
];
const RECIPE_FIELDS = [
  { key: "title", label: "名稱", required: true },
  { key: "media", label: "食譜 PDF", type: "media", frame: "recipe", pdfOnly: true, required: true },
];
const ALBUM_FIELDS = [
  { key: "title", label: "相簿名稱", required: true },
  { key: "date", label: "日期", type: "date", required: true },
  { key: "albumScope", label: "可見範圍", type: "albumAccess" },
  { key: "link", label: "雲端資料夾連結", type: "url", hint: "貼上 https:// 開頭的分享連結；留空就不顯示按鈕。請確認資料夾的檢視權限" },
];
const bodyText = b => Array.isArray(b) ? b.join("\n") : (b || "");

const STAFF_HOOKS = {
  news() {
    staffBar(`<button class="btn-sm caramel" data-new type="button">＋ 新增公告</button>`, "#news-filters");
    $("[data-new]").addEventListener("click", () => openEditor({
      title: "新增公告", fields: NEWS_FIELDS, value: { date: today(), type: "notice" }, saveLabel: "發布",
      onSave: v => { const n = Store.insert("news", { ...v, date: dotDate(v.date) }); if (!storageOk()) return false; return () => { toast("已發布"); return go(`news-detail.html?id=${n.id}`); }; },
    }));
  },
  "news-detail"() {
    const n = Store.get("news", getParam("id"));
    if (!n) return;
    staffBar(`<button class="btn-sm dark" data-edit type="button">✎ 編輯這則公告</button>`, "#article");
    $("[data-edit]").addEventListener("click", () => openEditor({
      title: "編輯公告", fields: NEWS_FIELDS, value: { ...n, date: isoDate(n.date), body: bodyText(n.body), type: newsCategory(n) },
      onSave: v => { Store.update("news", n.id, { ...v, date: dotDate(v.date) }); if (!storageOk()) return false; return reload; },
      onDelete: () => { Store.remove("news", n.id); go("news.html"); },
    }));
  },

  blog() {
    staffBar(`<button class="btn-sm caramel" data-new type="button">＋ 新增日誌</button>`, "#blog-grid");
    $("[data-new]").addEventListener("click", () => openEditor({
      title: "新增幹部日誌", fields: BLOG_FIELDS, value: { date: today(), author: currentUser().staffTitle || currentUser().name, art: "cupcake", tone: "t-cream" }, saveLabel: "發布",
      onSave: v => { const b = Store.insert("blog", { ...v, date: dotDate(v.date) }); if (!storageOk()) return false; return () => go(`blog-detail.html?id=${b.id}`); },
    }));
  },
  "blog-detail"() {
    const b = Store.get("blog", getParam("id"));
    if (!b) return;
    staffBar(`<button class="btn-sm dark" data-edit type="button">✎ 編輯這篇日誌</button>`, "#article");
    $("[data-edit]").addEventListener("click", () => openEditor({
      title: "編輯幹部日誌", fields: BLOG_FIELDS, value: { ...b, date: isoDate(b.date), body: bodyText(b.body) },
      onSave: v => { Store.update("blog", b.id, { ...v, date: dotDate(v.date) }); if (!storageOk()) return false; return reload; },
      onDelete: () => { Store.remove("blog", b.id); go("blog.html"); },
    }));
  },

  recipe() {
    staffBar(`<button class="btn-sm caramel" data-new type="button">＋ 新增食譜</button>`, "#recipe-grid");
    $("[data-new]").addEventListener("click", () => openEditor({
      title: "新增食譜", fields: RECIPE_FIELDS, value: {}, saveLabel: "新增",
      onSave: v => { const r = Store.insert("recipes", { title: v.title, media: v.media, art: "cupcake", tone: "t-cream" }); if (!storageOk()) return false; return () => go(`recipe-detail.html?id=${r.id}`); },
    }));
  },
  "recipe-detail"() {
    const r = Store.get("recipes", getParam("id"));
    if (!r) return;
    staffBar(`<button class="btn-sm dark" data-edit type="button">✎ 編輯這份食譜</button>`, "#article");
    $("[data-edit]").addEventListener("click", () => openEditor({
      title: "編輯食譜", fields: RECIPE_FIELDS, value: r,
      onSave: v => { Store.update("recipes", r.id, { title: v.title, media: v.media }); if (!storageOk()) return false; return reload; },
      onDelete: () => { Store.remove("recipes", r.id); go("recipe.html"); },
    }));
  },

  gallery() {
    staffBar(`<button class="btn-sm caramel" data-new type="button">＋ 新增相簿</button>`, "#gallery-grid");
    $("[data-new]").addEventListener("click", () => openEditor({
      title: "新增相簿", fields: ALBUM_FIELDS, value: { date: today(), membersOnly: true }, saveLabel: "建立",
      onSave: v => { const a = Store.insert("albums", { ...v, date: dotDate(v.date), art: "cupcake", tone: "t-cream", photos: [] }); if (!storageOk()) return false; return () => go(`gallery-detail.html?id=${a.id}`); },
    }));
  },
  "gallery-detail"() {
    const a = Store.get("albums", getParam("id"));
    if (!a) return;
    staffBar(`<button class="btn-sm dark" data-edit type="button">✎ 編輯相簿</button>
      <label class="btn-sm caramel upload-btn">＋ 上傳照片／PDF<input type="file" accept="${Media.ACCEPT}" multiple hidden></label>
      <span class="form-hint upload-status" role="status"></span>`, "#article");
    $("[data-edit]").addEventListener("click", () => openEditor({
      title: "編輯相簿", fields: ALBUM_FIELDS, value: { ...a, date: isoDate(a.date) },
      onSave: v => { Store.update("albums", a.id, { ...v, date: dotDate(v.date) }); if (!storageOk()) return false; return reload; },
      onDelete: () => { Store.remove("albums", a.id); go("gallery.html"); },
    }));
    const upload = async files => {
      const { items, errors } = await Media.fromFiles(files, msg => { $(".upload-status").textContent = msg; });
      let added = 0;
      for (const it of items) { a.photos.push(it); if (!Store.save()) { a.photos.pop(); errors.push("瀏覽器空間不足（預覽版限制），正式版會存在雲端"); break; } added++; }
      if (errors.length) alertBox(errors); else toast(`已加入 ${added} 張`);
      setTimeout(reload, errors.length ? 2500 : 400);
    };
    $(".upload-btn input").addEventListener("change", e => upload([...e.target.files]));
    document.addEventListener("dragover", e => e.preventDefault());
    document.addEventListener("drop", e => { e.preventDefault(); if (e.dataTransfer.files.length) upload([...e.dataTransfer.files]); });
    document.querySelectorAll(".photo-grid figure").forEach(fig => {
      const i = +fig.dataset.i;
      fig.insertAdjacentHTML("beforeend", `<div class="photo-tools">
        <input value="${esc(a.photos[i].caption || "")}" placeholder="照片說明" data-cap aria-label="照片說明">
        ${i ? `<button class="icon-btn" data-cover title="設為封面" type="button">★</button>` : `<span class="cover-tag">封面</span>`}
        <button class="icon-btn" data-delp title="刪除照片" type="button">✕</button></div>`);
      fig.querySelector("[data-cap]").addEventListener("change", e => { a.photos[i].caption = e.target.value; saved(); });
      fig.querySelector("[data-cover]")?.addEventListener("click", () => { a.photos.unshift(...a.photos.splice(i, 1)); Store.save(); reload(); });
      fig.querySelector("[data-delp]").addEventListener("click", async () => {
        if (!await confirmAction("移除照片", "移除", "這張照片將從相簿移除，確定繼續？", true)) return;
        a.photos.splice(i, 1); Store.save(); reload();
      });
    });
  },

  about() {
    staffBar(`<button class="btn-sm dark" data-edit type="button">✎ 編輯關於我們</button>`, "#about");
    $("[data-edit]").addEventListener("click", () => openEditor({
      title: "編輯關於我們",
      fields: [{ key: "body", label: "整頁內容", type: "textarea", rows: 20 }],
      value: { body: aboutText(Store.setting("about")) },
      onSave: v => { Store.setSetting("about", { body: v.body }); if (!storageOk()) return false; return reload; },
    }));
  },

  event() {
    staffBar(`<button class="btn-sm caramel" data-new type="button">＋ 新增活動</button>
      <select class="term-filter" aria-label="篩選活動學期" data-event-term><option value="*">全部學期</option>
      ${staffRounds().map(r=>`<option value="${esc(r.id)}">${esc(r.semester)}</option>`).join("")}
      <option value="">未分類</option></select>`, "main section.container > .section-head");
    styleTermMenu($("[data-event-term]"));
    $("[data-event-term]").onchange = e => {
      const matches = c => e.target.value==="*" || (c.roundId || "")===e.target.value;
      $("#event-upcoming").innerHTML = upcomingClasses().filter(matches).map(classCard).join("") || '<p class="empty">此學期沒有近期活動</p>';
      $("#event-past").innerHTML = pastClasses().filter(matches).map(classCard).join("") || '<p class="empty">此學期沒有歷史活動</p>';
    };
    $("[data-new]").addEventListener("click", () => openEditor({
      title: "新增活動", fields: CLASS_FIELDS, value: { roundId: $("[data-event-term]").value==="*" ? currentRound()?.id || "" : $("[data-event-term]").value, memberOpen: today(), singleOpen: today(), publicOpen: today(), fee: 300 }, saveLabel: "建立",
      onSave: v => {
        const id = `c${Date.now().toString(36)}`;
        // 類型、報名方式、插圖不再讓幹部選：新增的一律是社課、先搶先贏、預設插圖
        Store.all("classes").push({ id, type: "class", mode: "first", art: "cupcake", tone: "t-cream", ...v });
        Store.save(); return () => go(`event-detail.html?id=${id}`);
      },
    }));
  },

  "event-detail"() { renderClassStaff(); },

  members() { renderMembers(); },
};

/* ---------- 掛到各頁 ---------- */
Object.keys(STAFF_HOOKS).forEach(k => {
  const orig = PAGES[k];
  PAGES[k] = function () {
    if (orig) orig();
    const area = ["event", "event-detail", "members"].includes(k) ? "operations" : "content";
    if (k === "members" || isStaff(area)) STAFF_HOOKS[k]();
  };
});

function staffRounds() {
  const current = currentRound();
  return [current, ...(Store.setting("rounds") || []).filter(x=>x.id!==current?.id)].filter(Boolean);
}

function gridTools(root, table, cols, rows, filename, pay=null) {
  const grid=root.querySelector(`table[data-table="${table}"]`);
  if(!grid || grid.dataset.ready) return;
  grid.dataset.ready="1";
  const frame=grid.parentElement, bar=document.createElement("div");
  frame.classList.add("grid-frame");
  bar.className="grid-tools";
  const headers=[...grid.tHead.rows[0].cells], names=headers.map(h=>h.textContent);
  const entries=[...grid.tBodies[0].rows].map((tr,i)=>({tr,row:rows[i]}));
  const options=names.map((n,i)=>n?`<option value="${i}">${esc(n)}</option>`:"").join("");
  bar.innerHTML=`<select aria-label="搜尋欄位"><option value="">全部欄位</option>${options}</select>
    <input type="search" placeholder="搜尋表格" aria-label="搜尋表格"><span class="form-hint" role="status"></span>
    ${filename?'<button type="button" class="btn-sm" data-picked disabled>匯出已選</button>':""}
    ${pay?'<button type="button" class="btn-sm caramel" data-batch disabled>批次對帳</button>':""}`;
  frame.before(bar);
  const scrollHint=document.createElement("p");
  scrollHint.className="grid-scroll-hint";
  scrollHint.textContent="左右滑動查看完整表格 ↔";
  scrollHint.hidden=true;
  frame.before(scrollHint);
  const resize=new ResizeObserver(()=>{
    if (!frame.isConnected) { resize.disconnect(); return; }
    scrollHint.hidden=frame.scrollWidth <= frame.clientWidth + 1;
  });
  resize.observe(frame);
  const filter=bar.querySelector("select"), query=bar.querySelector("input");
  const picked=bar.querySelector("[data-picked]"), batch=bar.querySelector("[data-batch]");
  const all=document.createElement("input");
  all.type="checkbox";
  all.setAttribute("aria-label","全選目前顯示的列");
  const visible=()=>entries.filter(x=>!x.tr.hidden);
  const selection=()=>visible().filter(x=>x.check?.checked).map(x=>x.row);
  function refresh(){
    const shown=visible(), total=shown.length, selectable=shown.filter(x=>x.check).length, chosen=selection();
    all.checked=!!selectable && chosen.length===selectable;
    all.indeterminate=chosen.length>0 && !all.checked;
    all.disabled=!selectable;
    if(picked) picked.disabled=!chosen.length;
    if(batch) {
      batch.disabled=!chosen.length || chosen.some(r=>!pay.eligible(r));
      batch.title=batch.disabled?"請只勾選待對帳的款項":"核對已選款項";
    }
    bar.querySelector("span").textContent=`${total} 筆`+(chosen.length?` · 已選 ${chosen.length} 筆`:"")+(batch && batch.disabled && chosen.length?"，僅能對帳待核款項":"");
  }
  function value(tr,index){
    const cell=tr.cells[index], el=cell.querySelector("[data-k]");
    if(el?.tagName==="SELECT") return el.selectedOptions[0]?.text || "";
    return el ? el.value : cell.textContent.trim();
  }
  let matchesRow = () => true;
  query.oninput=filter.onchange=()=>{
    const q=query.value.trim().normalize("NFKC").toLowerCase();
    for(const x of entries){
      x.tr.hidden=!matchesRow(x.row) || (!!q && !names.some((n,i)=>n && (!filter.value || +filter.value===i) && value(x.tr,i).normalize("NFKC").toLowerCase().includes(q)));
      if(x.tr.hidden && x.check) x.check.checked=false;
    }
    refresh();
  };
  const collate=new Intl.Collator("zh-TW",{numeric:true,sensitivity:"base"});
  headers.forEach((th,i)=>{
    if(!names[i]) return;
    const btn=document.createElement("button");
    btn.type="button"; btn.className="grid-sort"; btn.textContent=names[i];
    btn.title="依"+names[i]+"排序";
    th.replaceChildren(btn);
    btn.onclick=()=>{
      const desc=th.getAttribute("aria-sort")==="ascending";
      headers.forEach(h=>h.removeAttribute("aria-sort"));
      th.setAttribute("aria-sort",desc?"descending":"ascending");
      const keys=new Map(entries.map(x=>[x,value(x.tr,i)]));
      entries.sort((a,b)=>(desc?-1:1)*collate.compare(keys.get(a),keys.get(b)));
      for (const {tr} of entries) grid.tBodies[0].append(tr);
    };
  });
  if(filename){
    headers[0].prepend(all);
    entries.forEach((x,i)=>{
      if (pay?.selectable && !pay.selectable(x.row)) return;
      const check=document.createElement("input");
      check.type="checkbox"; check.className="grid-pick";
      check.setAttribute("aria-label","選取 "+(x.row.name || x.row.sid || (i+1)));
      x.check=check;
      x.tr.cells[0].prepend(check);
      check.onchange=refresh;
    });
    all.onchange=()=>{ for(const x of visible()) if (x.check) x.check.checked=all.checked; refresh(); };
    picked.onclick=()=>downloadSheet(filename+"_已選",cols.filter(c=>c.key && (!c.html || c.text)),selection());
  }
  if(batch) batch.onclick=async()=>{
    const chosen=selection().map(row=>({...row}));
    if(!chosen.length || !chosen.every(pay.eligible)) return;
    const total=chosen.reduce((sum,row)=>sum+pay.amount(row),0);
    const lines=chosen.map(r=>`${r.name}（${r.sid}） NT$${pay.amount(r)} · 末五碼 ${r.last5 || r.feeLast5 || "未填"} · ${fmtTransfer(r.transferAt || r.feeTransferAt)}`);
    if(!await confirmAction("批次對帳","確認已收款",`共 ${chosen.length} 筆，合計 NT$${total.toLocaleString("zh-TW")}。\n${lines.join("\n")}\n${pay.note}`)) return;
    if(!grid.isConnected || batch.disabled) return;
    const panel=grid.closest(".staff-panel") || root;
    if(panel.dataset.reconciling) return;
    panel.dataset.reconciling="1";
    panel.inert=true;
    let count=0, unsure=false;
    try {
      if(!await Store.flush()) throw Error();
      for(const row of chosen){
        if(!grid.isConnected || !await pay.confirm(row)) break;
        count++;
        bar.querySelector("span").textContent=`已核對 ${count} / ${chosen.length}`;
      }
    } catch { unsure=true; }
    finally { panel.inert=false; delete panel.dataset.reconciling; }
    if(grid.isConnected) pay.render();
    toast(count===chosen.length?`已確認 ${count} 筆收款`:`已確認 ${count} 筆，${unsure?"連線異常":"資料已變更"}，已停止。請重新整理核對剩餘款項。`);
  };
  refresh();
  // 快速篩選和文字搜尋共用可見列，避免全選或對帳時包含隱藏的資料。
  return predicate => { matchesRow = predicate; query.oninput(); };
}
