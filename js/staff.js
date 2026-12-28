/* =========================================================
   幹部編輯功能
   以幹部身分瀏覽時，每一頁都會出現編輯按鈕，直接在該頁修改：
     公告 NEWS／社課 EVENT（含場次、參與名單、匯款、分組）／活動相簿 GALLERY
     食譜 RECIPE／關於我們 ABOUT（成為社員 MEMBERSHIP 的幹部功能在 js/membership.js）
   社員名單、社員申請、學期社費在「社員管理」頁（members.html，從 Profile 進入）。
   每個名單都能匯出 Excel 或複製貼到 Google 試算表。
   ========================================================= */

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

function exportRows(cols, rows) { return [cols.map(c => c.label), ...rows.map(r => cols.map(c => (c.text ? c.text(r) : r[c.key]) ?? ""))]; }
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
      return c.multiline ? `<div class="long-text answer-text">${text}</div>` : text;
    }
    const type = c.type === "date" || c.type === "number" ? c.type : "text";
    return `<input type="${type}" data-k="${c.key}" value="${esc(v)}" ${c.width ? `style="width:${c.width}"` : ""} aria-label="${esc(c.label)}">`;
  };
  return `<div class="scroll"><table class="admin-table" data-table="${table}">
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
    if (tr.dataset.confirm !== "1") {
      tr.dataset.confirm = "1"; const record = Store.all(tb.dataset.table)?.find(x => String(x.id) === tr.dataset.id);
      const label = record?.name || record?.title || tr.querySelector("input")?.value || "這筆資料";
      b.textContent = `確定刪除「${label}」？`; b.classList.add("danger");
      setTimeout(() => { tr.dataset.confirm = ""; b.textContent = "✕"; b.classList.remove("danger"); }, 2500);
      return;
    }
    const res = onDelete ? onDelete(tb.dataset.table, tr.dataset.id) : true;
    if (typeof res === "string") { tr.dataset.confirm = ""; b.textContent = "✕"; b.classList.remove("danger"); toast(res); return; }
    if (res !== false) Store.remove(tb.dataset.table, tr.dataset.id);
    b.disabled = true;
    if (!await Store.flush()) { b.disabled = false; return; }
    toast("已移至資源回收筒");
    after && after("delete");
  });
}

/* ---------- 編輯視窗 ---------- */
// fields: [{ key, label, type: text|textarea|date|number|select|check, options, hint, rows, required }]
function openEditor({ title, fields, value = {}, onSave, onDelete, saveLabel = "儲存" }) {
  value = { ...value };
  fields.forEach(f => { if (f.type === "datetime-local" && value[f.key] && value[f.key].length === 10) value[f.key] += "T00:00"; });
  const wrap = document.createElement("div");
  wrap.className = "modal";
  const input = f => {
    const v = value[f.key] ?? "";
    if (f.type === "albumAccess") {
      const locked = !!value.photos?.length;
      return `<select name="albumScope" aria-label="可見範圍" ${locked ? "disabled" : ""}>
        <option value="public">完全公開</option>
        <option value="activity" ${value.membersOnly ? "selected" : ""}>指定活動參與者及幹部</option></select>
        ${locked ? '<span class="form-hint">公開與限定照片分開儲存。若要切換，請另建相簿。</span>' : ""}
        <div data-activity><label for="album-event">選擇活動</label><select id="album-event" name="classId" required>
        <option value="">請選擇社課或活動</option>${allClasses().filter(hasSignup).map(c =>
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
  wrap.innerHTML = `<div class="modal-box" role="dialog" aria-label="${esc(title)}">
    <div class="modal-head"><h3>${esc(title)}</h3><button class="icon-btn" data-close type="button" aria-label="關閉">✕</button></div>
    <form>
      ${fields.map(f => `<div class="form-row"><label>${esc(f.label)}${f.required ? '<span class="req">*</span>' : ""}</label>${input(f)}${f.hint ? `<span class="form-hint">${esc(f.hint)}</span>` : ""}</div>`).join("")}
      <div class="modal-actions">
        ${onDelete ? `<button class="btn-sm danger-btn" data-delete type="button">刪除</button>` : ""}
        <span class="spacer"></span>
        <button class="btn-sm" data-close type="button">取消</button>
        <button class="btn-sm dark" type="submit">${esc(saveLabel)}</button>
      </div>
    </form></div>`;
  const close = () => wrap.remove();
  wrap.addEventListener("click", e => {
    if (e.target === wrap || e.target.closest("[data-close]")) {
      if (!wrap.querySelector("[data-dirty]") || confirm("變更尚未儲存，確定放棄修改？")) close();
    }
    const d = e.target.closest("[data-delete]");
    if (d) {
      if (d.dataset.sure !== "1") { d.dataset.sure = "1"; const affected = value.sessions ? Store.all("registrations").filter(x => x.classId === value.id).length + Store.all("waitlist").filter(x => x.classId === value.id).length + Store.all("lottery").filter(x => x.classId === value.id).length : 0;
        d.textContent = `確定刪除「${value.title || title}」${value.sessions ? `（關聯報名、候補及抽籤共 ${affected} 筆）` : ""}？`; return; }
      onDelete(); close();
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
  wrap.querySelector("form").addEventListener("submit", e => {
    e.preventDefault();
    for (const el of e.target.querySelectorAll("input[required][type=text],textarea[required]")) el.value = el.value.trim();
    if (!e.target.reportValidity()) return;
    if (wrap.querySelector(".media-field.busy")) { toast("檔案還在處理中，請稍等"); return; }
    const out = {};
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
      if (f.type === "sessions") return;
      if (f.type === "media") { out[f.key] = mediaState[f.key]; return; }
      const el = e.target.elements[f.key];
      out[f.key] = f.type === "check" ? el.checked : f.type === "number" ? +el.value : f.type === "textarea" ? el.value : el.value.trim();
    });
    if (scope && out.membersOnly) out.link = "";
    if (out.openAt && out.closeAt <= out.openAt) return toast("截止時間必須晚於開放時間");
    if (out.publishAt && out.publishAt < out.closeAt) return toast("公布時間不能早於截止時間");
    if (out.feeDue && out.feeDue < (out.publishAt || out.closeAt).slice(0,10)) return toast("繳費期限不能早於公布或截止日期");
    if (out.singleOpen < out.memberOpen || (out.publicOpen && out.publicOpen < out.singleOpen)) return toast("請依學期社員、單堂社員、非社員的順序開放報名");
    if (out.sessions && value.sessions) {
      const active = activeRegs().filter(x => x.classId === value.id);
      for (const session of value.sessions) {
        const count = active.filter(x => x.sessionId === session.id).length;
        if (count > (out.sessions.find(x => x.id === session.id)?.capacity ?? 0)) return toast(`這個場次已有 ${count} 人，不能移除或將名額調得更低`);
      }
    }
    if (onSave(out) !== false) close();
  });
  document.body.appendChild(wrap);
  const first = wrap.querySelector("input:not([type=checkbox]),textarea");
  first && first.focus();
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
      <div class="media-status"></div>
      ${list.length ? `<div class="media-thumbs">${list.map((m, i) => `
        <div class="media-thumb" data-i="${i}">
          ${Media.frame(m, frameName)}
          <div class="media-thumb-bar">${pdfOnly ? "" : i === 0 ? `<span class="cover-tag">封面</span>` : `<button type="button" class="icon-btn" data-first title="設為封面">★</button>`}
            <span class="media-name">${m.pdf ? `PDF p.${m.pdf.page}` : esc(m.name || "")}</span>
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
  { key: "body", label: "內容", type: "textarea", rows: 8, hint: "保留換行與空白行" },
  { key: "media", label: "海報、圖片或 PDF", type: "media" },
];
const BLOG_FIELDS = [
  { key: "date", label: "日期", type: "date", required: true },
  { key: "author", label: "作者", required: true },
  { key: "title", label: "標題", required: true },
  { key: "body", label: "內容", type: "textarea", rows: 10, hint: "保留換行與空白行" },
  { key: "media", label: "照片或檔案（第一張當封面）", type: "media" },
  { key: "art", label: "沒有照片時的插圖", type: "select", options: ART_OPTS },
  { key: "tone", label: "封面顏色", type: "select", options: TONE_OPTS },
];
const RECIPE_FIELDS = [
  { key: "title", label: "名稱", required: true },
  { key: "media", label: "食譜 PDF", type: "media", frame: "recipe", pdfOnly: true },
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
    if (!$("#content-bin")) {
      $("#news-filters").insertAdjacentHTML("beforebegin", '<details class="stage-more" id="content-bin"><summary>資源回收筒</summary><div></div></details>');
      const bin = $("#content-bin");
      bin.ontoggle = () => { if (bin.open) loadOperations(bin.querySelector("div"), false); };
    }
    $("[data-new]").addEventListener("click", () => openEditor({
      title: "新增公告", fields: NEWS_FIELDS, value: { date: today(), type: "notice" }, saveLabel: "發布",
      onSave: v => { const n = Store.insert("news", { ...v, date: dotDate(v.date) }); if (!storageOk()) return false; toast("已發布"); if (!storageOk()) return false; go(`news-detail.html?id=${n.id}`); },
    }));
  },
  "news-detail"() {
    const n = Store.get("news", getParam("id"));
    if (!n) return;
    staffBar(`<button class="btn-sm dark" data-edit type="button">✎ 編輯這則公告</button>`, "#article");
    $("[data-edit]").addEventListener("click", () => openEditor({
      title: "編輯公告", fields: NEWS_FIELDS, value: { ...n, date: isoDate(n.date), body: bodyText(n.body), type: newsCategory(n) },
      onSave: v => { Store.update("news", n.id, { ...v, date: dotDate(v.date) }); if (!storageOk()) return false; reload(); },
      onDelete: () => { Store.remove("news", n.id); go("news.html"); },
    }));
  },

  blog() {
    staffBar(`<button class="btn-sm caramel" data-new type="button">＋ 新增日誌</button>`, "#blog-grid");
    $("[data-new]").addEventListener("click", () => openEditor({
      title: "新增幹部日誌", fields: BLOG_FIELDS, value: { date: today(), author: currentUser().staffTitle || currentUser().name, art: "cupcake", tone: "t-cream" }, saveLabel: "發布",
      onSave: v => { const b = Store.insert("blog", { ...v, date: dotDate(v.date) }); if (!storageOk()) return false; go(`blog-detail.html?id=${b.id}`); },
    }));
  },
  "blog-detail"() {
    const b = Store.get("blog", getParam("id"));
    if (!b) return;
    staffBar(`<button class="btn-sm dark" data-edit type="button">✎ 編輯這篇日誌</button>`, "#article");
    $("[data-edit]").addEventListener("click", () => openEditor({
      title: "編輯幹部日誌", fields: BLOG_FIELDS, value: { ...b, date: isoDate(b.date), body: bodyText(b.body) },
      onSave: v => { Store.update("blog", b.id, { ...v, date: dotDate(v.date) }); if (!storageOk()) return false; reload(); },
      onDelete: () => { Store.remove("blog", b.id); go("blog.html"); },
    }));
  },

  recipe() {
    staffBar(`<button class="btn-sm caramel" data-new type="button">＋ 新增食譜</button>`, "#recipe-grid");
    $("[data-new]").addEventListener("click", () => openEditor({
      title: "新增食譜", fields: RECIPE_FIELDS, value: {}, saveLabel: "新增",
      onSave: v => { const r = Store.insert("recipes", { title: v.title, media: v.media, art: "cupcake", tone: "t-cream" }); if (!storageOk()) return false; go(`recipe-detail.html?id=${r.id}`); },
    }));
  },
  "recipe-detail"() {
    const r = Store.get("recipes", getParam("id"));
    if (!r) return;
    staffBar(`<button class="btn-sm dark" data-edit type="button">✎ 編輯這份食譜</button>`, "#article");
    $("[data-edit]").addEventListener("click", () => openEditor({
      title: "編輯食譜", fields: RECIPE_FIELDS, value: r,
      onSave: v => { Store.update("recipes", r.id, { title: v.title, media: v.media }); if (!storageOk()) return false; reload(); },
      onDelete: () => { Store.remove("recipes", r.id); go("recipe.html"); },
    }));
  },

  gallery() {
    staffBar(`<button class="btn-sm caramel" data-new type="button">＋ 新增相簿</button>`, "#gallery-grid");
    $("[data-new]").addEventListener("click", () => openEditor({
      title: "新增相簿", fields: ALBUM_FIELDS, value: { date: today(), membersOnly: true }, saveLabel: "建立",
      onSave: v => { const a = Store.insert("albums", { ...v, date: dotDate(v.date), art: "cupcake", tone: "t-cream", photos: [] }); if (!storageOk()) return false; go(`gallery-detail.html?id=${a.id}`); },
    }));
  },
  "gallery-detail"() {
    const a = Store.get("albums", getParam("id"));
    if (!a) return;
    staffBar(`<button class="btn-sm dark" data-edit type="button">✎ 編輯相簿</button>
      <label class="btn-sm caramel upload-btn">＋ 上傳照片／PDF<input type="file" accept="${Media.ACCEPT}" multiple hidden></label>
      <span class="form-hint upload-status"></span>`, "#article");
    $("[data-edit]").addEventListener("click", () => openEditor({
      title: "編輯相簿", fields: ALBUM_FIELDS, value: { ...a, date: isoDate(a.date) },
      onSave: v => { Store.update("albums", a.id, { ...v, date: dotDate(v.date) }); if (!storageOk()) return false; reload(); },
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
      fig.querySelector("[data-delp]").addEventListener("click", e => {
        if (e.target.dataset.sure !== "1") { e.target.dataset.sure = "1"; e.target.textContent = "確定？"; e.target.classList.add("danger"); return; }
        a.photos.splice(i, 1); Store.save(); reload();
      });
    });
  },

  about() {
    staffBar(`<button class="btn-sm dark" data-edit type="button">✎ 編輯關於我們</button>`, "#about");
    $("[data-edit]").addEventListener("click", () => openEditor({
      title: "編輯關於我們",
      fields: [{ key: "body", label: "整頁內容", type: "textarea", rows: 20, hint: "全部打在這一格，可自由換行、調整順序。行首「# 」是大標題、「## 」是小標題、「- 」是清單；**文字** 是粗體；[文字](網址) 是連結" }],
      value: { body: aboutText(Store.setting("about")) },
      onSave: v => { Store.setSetting("about", { body: v.body }); if (!storageOk()) return false; reload(); },
    }));
  },

  event() {
    staffBar(`<button class="btn-sm caramel" data-new type="button">＋ 新增社課</button>
      <select aria-label="篩選活動學期" data-event-term><option value="*">全部學期</option>
      ${staffRounds().map(r=>`<option value="${esc(r.id)}">${esc(r.semester)}</option>`).join("")}
      <option value="">未分類</option></select>`, "main section.container > .section-head");
    $("[data-event-term]").onchange = e => {
      const matches = c => e.target.value==="*" || (c.roundId || "")===e.target.value;
      $("#event-upcoming").innerHTML = upcomingClasses().filter(matches).map(classCard).join("") || '<p class="empty">此學期沒有近期活動</p>';
      $("#event-past").innerHTML = pastClasses().filter(matches).map(classCard).join("") || '<p class="empty">此學期沒有歷史活動</p>';
    };
    $("[data-new]").addEventListener("click", () => openEditor({
      title: "新增社課", fields: CLASS_FIELDS, value: { roundId: currentRound()?.id || "", memberOpen: today(), singleOpen: today(), publicOpen: today(), fee: 300 }, saveLabel: "建立",
      onSave: v => {
        const id = `c${Date.now().toString(36)}`;
        // 類型、報名方式、插圖不再讓幹部選：新增的一律是社課、先搶先贏、預設插圖
        Store.all("classes").push({ id, type: "class", mode: "first", art: "cupcake", tone: "t-cream", ...v });
        Store.save(); go(`event-detail.html?id=${id}`);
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

// 預覽版僅模擬設定，絕不發送郵件。
async function operations(action="list", id=null) {
  if (Store.live) return Api.operations(action,id);
  const choices = Store.all("users").filter(u=>u.role==="staff" && u.email);
  const bin = Store.setting("recycle") || [];
  if (action==="test" && !choices.some(x=>x.id===id)) return {ok:false};
  if (action==="test" || action==="live") Store.setSetting("recipient",action==="test" ? id : null);
  if (action==="restore") {
    const i = bin.findIndex(x=>x.id===id), entry = bin[i];
    if (!entry || Store.get(entry.source,entry.row.id)) return {ok:false};
    if (entry.source==="registrations") {
      const row = entry.row, c = findClass(row.classId), slot = c?.sessions.find(x=>x.id===row.sessionId);
      if (!slot || c.archived || (row.status!=="cancelled" && (remaining(slot)<=0 ||
        activeRegs().some(x=>x.classId===c.id && row.sid && x.sid===row.sid)))) return {ok:false};
    }
    Store.all(entry.source).push(entry.row);
    bin.splice(i,1); Store.save();
  }
  return {ok:true,choices,bin,recipient:Store.setting("recipient")};
}

async function loadOperations(root, mail) {
  root.innerHTML = '<p role="status">讀取中…</p>';
  let data;
  try { data = await operations(); } catch {}
  if (!data?.ok) { root.textContent = "讀取失敗，請關閉後重新展開。"; return; }
  const labels = {users:"非社員",profiles:"非社員",classes:"活動",sessions:"場次",applications:"申請",registrations:"報名",news:"公告",blog:"日誌",albums:"相簿",recipes:"食譜"};
  const receiver = data.choices?.find(x=>x.id===data.recipient);
  if (mail) root.parentElement.querySelector("summary").textContent =
    `寄信設定與資源回收筒 · ${data.recipient ? "測試模式" : "正式模式"}`;
  root.innerHTML = `${mail ? `<div class="sub-panel">
    <h4>通知信 · ${data.recipient ? "測試模式" : "正式模式"}</h4>
    <p>${data.recipient ? `測試信僅寄至 ${esc(receiver?.email || "已失效的帳號（停止寄送）")}` : "通知會寄給實際收件人。"}</p>
    <label>指定幹部信箱<select data-recipient><option value="">請選擇已驗證的幹部信箱</option>
    ${data.choices.map(x=>`<option value="${esc(x.id)}" ${x.id===data.recipient?"selected":""}>${esc(x.name)} · ${esc(x.email)}</option>`).join("")}</select></label>
    <p class="form-hint">啟用後，尚未寄出的正式通知及新通知會改寄指定信箱。已指定的測試信不會轉寄給社員。</p>
    <div class="admin-toolbar"><button type="button" class="btn-sm dark" data-mode="test">${data.recipient?"更新測試信箱":"開啟測試模式"}</button>
    ${data.recipient?'<button type="button" class="btn-sm" data-mode="live">恢復正式寄信</button>':""}</div></div>` : ""}
    <div class="sub-panel"><h4>資源回收筒（${data.bin.length}）</h4>
    <p class="form-hint">只列出啟用後刪除且你有權還原的資料。相同編號、學號或名額衝突時不會覆蓋現有資料。</p>
    ${data.bin.map(x=>`<div class="admin-toolbar"><span>${esc(labels[x.source] || x.source)} · ${esc(x.label)}<br><small>${esc(taipeiTime(Date.parse(x.at)).slice(0,16).replace("T"," "))}</small></span>
    <button class="btn-sm" type="button" data-restore="${esc(x.id)}">還原</button></div>`).join("")}</div>`;
  root.onclick = async e => {
    const btn = e.target.closest("button");
    if (!btn || root.hasAttribute("aria-busy")) return;
    const action = btn.dataset.mode || "restore";
    const picker = root.querySelector("[data-recipient]");
    const id = action==="test" ? picker.value : btn.dataset.restore || null;
    if (action==="test" && !id) return toast("請先選擇幹部信箱");
    if (action==="restore" && document.querySelector("[data-dirty]")) return toast("請先儲存尚未完成的編輯");
    const prompt = action==="test" ? `確定將待寄及新通知改寄至 ${picker.selectedOptions[0].textContent}？` :
      action==="live" ? "確定恢復正式寄信？新通知將寄給實際收件人。" : `確定還原 ${btn.parentElement.querySelector("span").innerText}？`;
    if (!confirm(prompt)) return;
    root.setAttribute("aria-busy","true"); btn.disabled = true;
    try {
      const res = await operations(action,id);
      if (!res.ok) return toast(res.code==="sending" ? "有通知寄送中，請稍後再切換" : "操作未完成，請核對名額、學號、關聯資料或權限");
      if (action==="restore") return reload();
      await loadOperations(root,mail);
      toast("寄信模式已更新");
    } catch { toast("無法確認結果，請重新整理後核對"); }
    finally { root.removeAttribute("aria-busy"); btn.disabled=false; }
  };
}
