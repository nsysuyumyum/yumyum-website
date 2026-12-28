/* =========================================================
   幹部編輯功能
   以幹部身分瀏覽時，每一頁都會出現編輯按鈕，直接在該頁修改：
     公告 NEWS／社課 EVENT（含場次、參與名單、匯款、分組）／活動相簿 GALLERY
     食譜 RECIPE／關於我們 ABOUT（成為社員 MEMBERSHIP 的幹部功能在 js/membership.js）
   社員名單、社員申請、學期社費在「社員管理」頁（members.html，從 Profile 進入）。
   每個名單都能匯出 Excel 或複製貼到 Google 試算表。
   ========================================================= */

const isStaff = (area = "operations") => { const u = typeof currentUser === "function" && currentUser(); return !!u && u.role === "staff" && (!Store.live || Backend.canManage(area)); };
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
function toast(msg) {
  let t = $(".toast");
  if (!t) { t = document.createElement("div"); t.className = "toast"; document.body.appendChild(t); }
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(t._h);
  t._h = setTimeout(() => t.classList.remove("show"), 2800);
}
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
    if (el.type === "number") val = +val;
    const res = onEdit ? onEdit(tb.dataset.table, tr.dataset.id, el.dataset.k, val) : true;
    if (typeof res === "string") {
      const row = Store.get(tb.dataset.table, tr.dataset.id), old = row ? row[el.dataset.k] : "";
      if (el.type === "checkbox") el.checked = !!old; else el.value = old ?? "";
      toast(res); return;
    }
    if (res !== false) Store.update(tb.dataset.table, tr.dataset.id, { [el.dataset.k]: val });
    toast("已儲存");
    after && after(el.dataset.k);
  });
  root.addEventListener("click", e => {
    const b = e.target.closest("[data-del]");
    if (!b) return;
    const tr = b.closest("tr[data-id]"), tb = b.closest("table[data-table]");
    if (tr.dataset.confirm !== "1") {
      tr.dataset.confirm = "1"; b.textContent = "確定刪除？"; b.classList.add("danger");
      setTimeout(() => { tr.dataset.confirm = ""; b.textContent = "✕"; b.classList.remove("danger"); }, 2500);
      return;
    }
    const res = onDelete ? onDelete(tb.dataset.table, tr.dataset.id) : true;
    if (typeof res === "string") { tr.dataset.confirm = ""; b.textContent = "✕"; b.classList.remove("danger"); toast(res); return; }
    if (res !== false) Store.remove(tb.dataset.table, tr.dataset.id);
    toast("已刪除");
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
    if (e.target === wrap || e.target.closest("[data-close]")) close();
    const d = e.target.closest("[data-delete]");
    if (d) {
      if (d.dataset.sure !== "1") { d.dataset.sure = "1"; d.textContent = "再按一次確認刪除"; return; }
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
    $("[data-new]").addEventListener("click", () => openEditor({
      title: "新增公告", fields: NEWS_FIELDS, value: { date: TODAY, type: "notice" }, saveLabel: "發布",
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
      title: "新增幹部日誌", fields: BLOG_FIELDS, value: { date: TODAY, author: currentUser().staffTitle || currentUser().name, art: "cupcake", tone: "t-cream" }, saveLabel: "發布",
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
      title: "新增相簿", fields: ALBUM_FIELDS, value: { date: TODAY, membersOnly: true }, saveLabel: "建立",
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
    staffBar(`<button class="btn-sm caramel" data-new type="button">＋ 新增社課</button>`, "main section.container > .section-head");
    $("[data-new]").addEventListener("click", () => openEditor({
      title: "新增社課", fields: CLASS_FIELDS, value: { memberOpen: TODAY, singleOpen: TODAY, publicOpen: TODAY, fee: 300 }, saveLabel: "建立",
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

/* ---------- 社課頁的幹部區 ---------- */
// 既有場次沿用原 ID，刪除仍走場次管理的報名檢查。新增列只在送出時寫入。
function setupSlots(container, existing) {
  const refresh = () => [...container.children].forEach((row, i) => {
    row.querySelector("legend").textContent = `場次 ${i + 1}`;
    const remove = row.querySelector("[data-remove-slot]");
    if (remove) remove.hidden = container.children.length < 2;
  });
  const clearErrors = () => container.querySelectorAll("input").forEach(input => input.setCustomValidity(""));
  container.addEventListener("input", clearErrors);
  function append(s = {}) {
    const row = document.createElement("fieldset");
    row.className = "schedule-slot";
    row.dataset.id = s.id || "";
    const range = s.time?.match(/^([01]\d|2[0-3]):([0-5]\d)\s*[-–—~～]\s*([01]\d|2[0-3]):([0-5]\d)$/);
    const times = s.id && !range
      ? `<label class="legacy-time">時間<input data-time value="${esc(s.time || "")}" placeholder="17:30–20:30"></label>`
      : `<label>開始<input data-start type="time" required value="${range ? range[1]+":"+range[2] : "17:30"}"></label>
         <label>結束<input data-end type="time" required value="${range ? range[3]+":"+range[4] : "20:30"}"></label>`;
    row.innerHTML = `<legend></legend><div class="slot-fields">
      <label class="slot-date">日期<input data-date type="date" required value="${esc(s.date || inDays(7))}"></label>
      ${times}
      <label class="slot-place">地點<input data-place placeholder="例：CM1037" value="${esc(s.place || "")}" ${s.id && !s.place ? "" : "required"}></label>
      <label>名額<input data-capacity type="number" required min="0" max="2147483647" value="${esc(s.capacity ?? 24)}"></label>
      </div>${s.id ? "" : '<button class="view-more" type="button" data-remove-slot>移除此場次</button>'}`;
    row.querySelector("[data-remove-slot]")?.addEventListener("click", () => {
      if (container.children.length > 1) { row.remove(); clearErrors(); refresh(); }
    });
    container.append(row);
    refresh();
    return row;
  }
  if (existing.length) existing.forEach(append); else append();
  container.parentElement.querySelector("[data-more-slot]").onclick = () => {
    const last = container.lastElementChild;
    const row = append({ date: last.querySelector("[data-date]").value, capacity: last.querySelector("[data-capacity]").value || 24 });
    row.querySelector("[data-date]").focus();
  };
  return () => {
    const sessions = [];
    for (const row of container.children) {
      const field = key => row.querySelector("[data-" + key + "]");
      const invalid = (input, msg) => { input.setCustomValidity(msg); input.reportValidity(); return null; };
      const date = field("date").value, place = field("place").value.trim();
      const start = field("start")?.value, end = field("end")?.value;
      if (start && end <= start) return invalid(field("end"), "結束時間須晚於開始時間");
      if (field("place").required && !place) return invalid(field("place"), "請填寫場次地點");
      const time = start ? start + "–" + end : field("time").value.trim();
      if (sessions.some(s => s.date === date && s.time === time && s.place === place))
        return invalid(field("place"), "這組日期、時間與地點已新增");
      sessions.push({ id: row.dataset.id || "s" + crypto.randomUUID(), date, time, place, capacity: +field("capacity").value });
    }
    return sessions.sort((a,b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
  };
}
const CLASS_FIELDS = [
  { key: "title", label: "名稱", required: true },
  { key: "sessions", label: "時間與地點", type: "sessions", hint: "每組為一個獨立報名場次，時間採台灣時間。" },
  { key: "desc", label: "介紹", type: "textarea", rows: 3 },
  { key: "memberOpen", label: "① 學期社員開始報名", type: "datetime-local", required: true },
  { key: "singleOpen", label: "② 單堂社員開始報名", type: "datetime-local", required: true },
  { key: "publicOpen", label: "③ 非社員開始報名", type: "datetime-local", hint: "建議錯開時間（例如晚上 9 點）；每一級從開放時間起可以報名，前面的人也還能繼續報；社員限定活動不用填" },
  { key: "fee", label: "費用", type: "number", required: true },
  { key: "payers", label: "收費對象", type: "payers" },
  { key: "media", label: "社課海報、圖片或 PDF（第一張當封面）", type: "media", frame: "square" },
];
/* ---------- 簽到表 PDF（A4，每個場次一頁；每列兩組，每人一格名字＋一格簽名） ----------
   用 canvas 畫好每一頁，再包成 PDF（每頁一張圖），不需要外部套件，列印用 */
function groupsOf(regs) {
  const map = new Map();
  regs.forEach(r => { const k = r.group ? String(r.group) : ""; if (!map.has(k)) map.set(k, []); map.get(k).push(r); });
  return [...map.entries()].sort((a, b) => (a[0] === "") - (b[0] === "") || (+a[0] || 0) - (+b[0] || 0) || a[0].localeCompare(b[0]))
    .map(([k, list]) => ({ label: k ? `第 ${k} 組` : "未分組", names: list.map(r => r.name || "") }));
}
// 先顯示簽到表，確認後再下載 PDF
function showSignin(pages, name) {
  const wrap = document.createElement("div");
  wrap.className = "modal";
  wrap.innerHTML = `<div class="modal-box signin-box" role="dialog" aria-label="簽到表">
    <div class="modal-head"><h3>簽到表（${pages.length} 頁）</h3><button class="icon-btn" data-close type="button" aria-label="關閉">✕</button></div>
    <p class="form-hint">確認名單和分組沒問題再下載 PDF 列印（A4）。要調整分組，關掉後在名單裡改組別或重新產生分組，再按一次「簽到表」。</p>
    <div class="signin-pages">${pages.map((cv, i) => `<img src="${cv.toDataURL("image/jpeg", 0.9)}" alt="簽到表第 ${i + 1} 頁">`).join("")}</div>
    <div class="modal-actions"><span class="spacer"></span>
      <button class="btn-sm" data-close type="button">關閉</button>
      <button class="btn-sm dark" data-dl type="button">⬇ 下載 PDF</button></div></div>`;
  document.body.appendChild(wrap);
  wrap.addEventListener("click", e => {
    if (e.target === wrap || e.target.closest("[data-close]")) wrap.remove();
    if (e.target.closest("[data-dl]")) { saveBlob(pagesToPDF(pages), `${name}.pdf`); toast("簽到表 PDF 已下載"); }
  });
}
function saveBlob(blob, filename) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = filename;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
async function signinPages(sheets) {
  const W = 595.28, H = 841.89, M = 48, GAP = 16, HEAD = 26, SCALE = 200 / 72;   // 單位 pt；200 dpi
  let ROW = 36;
  const FONT = '"Noto Sans TC", "PingFang TC", "Microsoft JhengHei", "Heiti TC", sans-serif';
  try { await document.fonts.load(`16px "Noto Sans TC"`); } catch (e) {}
  const pages = [];
  const newPage = title => {
    const cv = document.createElement("canvas"); cv.width = Math.round(W * SCALE); cv.height = Math.round(H * SCALE);
    const g = cv.getContext("2d"); g.scale(SCALE, SCALE);
    g.fillStyle = "#fff"; g.fillRect(0, 0, W, H);
    g.fillStyle = "#1a5fd0"; g.font = `bold 17px ${FONT}`; g.textAlign = "center"; g.textBaseline = "middle";
    fitText(g, title, W / 2, M + 4, W - M * 2, 17, 11, "bold");
    pages.push(cv); return { g, y: M + 34 };
  };
  // 名字太長：先縮小字，還放不下就分兩行
  function fitText(g, text, x, y, maxW, size, min, weight = "") {
    let s = size;
    for (; s > min; s -= 0.5) { g.font = `${weight} ${s}px ${FONT}`; if (g.measureText(text).width <= maxW) break; }
    if (g.measureText(text).width <= maxW) { g.fillText(text, x, y); return; }
    const words = text.includes(" ") ? text.split(" ") : [...text];
    let line1 = "";
    for (const w of words) { const t = line1 ? line1 + (text.includes(" ") ? " " : "") + w : w; if (g.measureText(t).width > maxW && line1) break; line1 = t; }
    const line2 = text.slice(line1.length).trim();
    g.fillText(line1, x, y - s * 0.6); g.fillText(line2, x, y + s * 0.6);
  }
  const colW = (W - M * 2) / 2, nameW = colW * 0.36;
  const drawGroup = (g, grp, x, y, rows) => {
    g.strokeStyle = "#000"; g.lineWidth = 0.8; g.fillStyle = "#000"; g.textAlign = "center"; g.textBaseline = "middle";
    g.strokeRect(x, y, colW, HEAD + rows * ROW);
    g.font = `bold 12px ${FONT}`; g.fillText(grp.label, x + colW / 2, y + HEAD / 2);
    for (let i = 0; i < rows; i++) {
      const ry = y + HEAD + i * ROW;
      g.beginPath(); g.moveTo(x, ry); g.lineTo(x + colW, ry); g.moveTo(x + nameW, ry); g.lineTo(x + nameW, ry + ROW); g.stroke();
      if (grp.names[i]) fitText(g, grp.names[i], x + nameW / 2, ry + ROW / 2, nameW - 8, 13, 10.5);
    }
  };
  for (const sh of sheets) {
    // 一個場次盡量放在同一頁：格子高度 36pt，放不下就縮小（最小 26pt），再放不下才換頁
    const pairs = [];
    for (let i = 0; i < sh.groups.length; i += 2) pairs.push(Math.max(...sh.groups.slice(i, i + 2).map(x => x.names.length)));
    const avail = H - M - (M + 34), totalRows = pairs.reduce((a, b) => a + b, 0);
    const fit = (avail - pairs.length * (HEAD + GAP) + GAP) / totalRows;
    ROW = fit >= 26 ? Math.min(36, fit) : 32;   // 一頁放不下就不硬擠，用好簽名的高度分頁
    let p = newPage(sh.title), first = true;
    for (let i = 0; i < sh.groups.length; i += 2) {
      const pair = sh.groups.slice(i, i + 2), rows = Math.max(...pair.map(x => x.names.length));
      const h = HEAD + rows * ROW;
      if (!first && p.y + h > H - M) p = newPage(`${sh.title}（續）`);
      pair.forEach((grp, k) => drawGroup(p.g, grp, M + k * colW, p.y, rows));
      p.y += h + GAP; first = false;
    }
  }
  return pages;
}
// 把每一頁的 canvas（JPEG）包成 PDF
function pagesToPDF(pages) {
  const W = 595.28, H = 841.89;
  const enc = new TextEncoder(), chunks = [], offsets = [];
  let len = 0;
  const push = d => { const b = typeof d === "string" ? enc.encode(d) : d; chunks.push(b); len += b.length; };
  const obj = (n, body) => { offsets[n] = len; push(`${n} 0 obj\n`); body(); push("\nendobj\n"); };
  push("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  const n = pages.length, kids = pages.map((_, i) => `${3 + i * 3} 0 R`).join(" ");
  obj(1, () => push("<< /Type /Catalog /Pages 2 0 R >>"));
  obj(2, () => push(`<< /Type /Pages /Count ${n} /Kids [${kids}] >>`));
  for (let i = 0; i < n; i++) {
    const cv = pages[i], jpg = Uint8Array.from(atob(cv.toDataURL("image/jpeg", 0.9).split(",")[1]), ch => ch.charCodeAt(0));
    const pg = 3 + i * 3, content = `q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`;
    obj(pg, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 ${pg + 2} 0 R >> >> /Contents ${pg + 1} 0 R >>`));
    obj(pg + 1, () => push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`));
    obj(pg + 2, () => { push(`<< /Type /XObject /Subtype /Image /Width ${cv.width} /Height ${cv.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`); push(jpg); push("\nendstream"); });
  }
  const total = 3 + n * 3, xref = len;
  push(`xref\n0 ${total}\n0000000000 65535 f \n` + offsets.slice(1, total).map(o => String(o).padStart(10, "0") + " 00000 n \n").join(""));
  push(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(chunks, { type: "application/pdf" });
}
const inDays = n => { const d = new Date(TODAY + "T00:00:00"); d.setDate(d.getDate() + n); return localIso(d).slice(0, 10); };
const rosterState = { session: "all", pendingOnly: false };

function renderClassStaff() {
  const box = $("#staff-class");
  if (!box) return;
  const c = findClass(getParam("id"));
  const rerender = () => PAGES["event-detail"]();
  if (!hasSignup(c)) {
    box.innerHTML = `<div class="staff-panel"><div class="staff-panel-head"><span class="staff-tag">✎ 幹部編輯</span><h3>${esc(c.title)}・活動管理</h3><span class="spacer"></span><button class="btn-sm" data-edit type="button">✎ 編輯活動資訊</button>
      <span class="form-hint">在編輯裡勾選「活動需要報名」，就會出現報名與名單管理</span></div>${sessionTable(c, false)}${paras(c.desc)}</div>`;
    box.querySelector("[data-edit]").addEventListener("click", () => openEditor({ title: "編輯活動", fields: CLASS_FIELDS, value: c, onSave: v => { Object.assign(c, v); Store.save(); if (!storageOk()) return false; rerender(); } }));
    return;
  }
  if (rosterState.session !== "all" && !c.sessions.some(s => s.id === rosterState.session)) rosterState.session = "all";
  const sessOpts = c.sessions.map(s => [s.id, sessLabel(s)]);
  const sessCols = [
    { key: "date", label: "日期", type: "date" }, { key: "time", label: "時間", width: "8em" }, { key: "place", label: "地點", width: "7em" },
    { key: "capacity", label: "名額", type: "number", width: "5em" },
    { key: "taken", label: "已佔名額", type: "view", text: r => taken(r) }, { key: "left", label: "剩餘", type: "view", text: r => remaining(r) },
  ];
  const all = Store.all("registrations").filter(r => r.classId === c.id);
  const rows = all.filter(r => (rosterState.session === "all" || r.sessionId === rosterState.session) && (!rosterState.pendingOnly || r.status === "reviewing"))
    .sort((a, b) => a.sessionId.localeCompare(b.sessionId) || String(a.group).localeCompare(String(b.group), undefined, { numeric: true }) || a.name.localeCompare(b.name));
  const cols = [
    { key: "sessionId", label: "場次", type: "select", options: sessOpts, text: r => optLabel(sessOpts, r.sessionId) },
    { key: "name", label: "姓名", width: "6em" }, { key: "sid", label: "學號", width: "8em" }, { key: "dept", label: "系級", width: "6em" },
    { key: "kind", label: "身分", type: "select", options: KIND_OPTS, text: r => optLabel(KIND_OPTS, r.kind) },
    { key: "friends", label: "共同參與人", width: "9em" }, { key: "last5", label: "末五碼", width: "4.5em" },
    { key: "transferAt", label: "匯款時間", type: "view", text: r => fmtTransfer(r.transferAt) },
    { key: "fee", label: "金額", type: "view", text: r => r.fee ? `NT$${r.fee}` : "免費" },
    { key: "status", label: "狀態", type: "select", options: STATUS_OPTS,
      html: r => {
        const options = STATUS_OPTS.filter(([value]) => value === r.status || !r.fee || ["cancelled","held"].includes(value));
        return `<select data-k="status" aria-label="報名狀態">${options.map(([value,label]) => `<option value="${value}" ${value === r.status ? "selected" : ""}>${label}</option>`).join("")}</select>
          ${r.status === "reviewing" && r.fee > 0 ? '<button type="button" class="btn-sm caramel" data-reconcile>確認收款</button>' : ""}`;
      },
      text: r => optLabel(STATUS_OPTS, r.status) + (r.status === "held" ? `（${holdUntil(r)} 前）` : r.cancelReason === "expired" ? "（逾期自動取消）" : "") },
    { key: "group", label: "組別", width: "3em" },
  ];
  const live = all.filter(r => r.status !== "cancelled" && (rosterState.session === "all" || r.sessionId === rosterState.session));
  const n = k => live.filter(r => r.kind === k).length;
  const cap = c.sessions.filter(s => rosterState.session === "all" || s.id === rosterState.session).reduce((a, s) => a + (s.capacity || 0), 0);
  const pending = live.filter(r => r.status === "reviewing");
  const held = live.filter(r => r.status === "held");

  box.innerHTML = `<div class="staff-panel">
    <div class="staff-panel-head"><span class="staff-tag">✎ 幹部編輯</span><h3>${esc(c.title)}・${c.type === "class" ? "社課" : "活動"}管理${c.membersOnly ? "（社員限定）" : ""}</h3><span class="spacer"></span>
      <button class="btn-sm" data-edit type="button">✎ 編輯${c.type === "class" ? "社課" : "活動"}資訊</button></div>

    ${paras(c.desc)}
    ${hasPayingTier(c) && !bankReady() ? bankNotice(true) : ""}
    <p class="form-hint" style="margin-top:8px">各身分開放：${tiersFor(c).map((t, i) => `${t.label} ${fmtDate(openDate(c, i))}`).join("　→　")}　｜　額滿為止；保留名額後 ${HOLD_HOURS} 小時內沒完成會自動取消</p>

    <h4 class="staff-h">場次與名額</h4>
    ${editableTable("sessions", sessCols, c.sessions, { empty: "還沒有場次" })}
    <button class="btn-sm" data-add-session type="button" style="margin-top:10px">＋ 新增場次</button>

    <h4 class="staff-h" id="roster">參與名單</h4>
    <div class="admin-toolbar">
      <select data-f="session"><option value="all">全部場次</option>${sessOpts.map(([v, l]) => `<option value="${v}" ${rosterState.session === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>
      <label class="check-line"><input type="checkbox" data-f="pending" ${rosterState.pendingOnly ? "checked" : ""}> 只看待對帳</label>
      <span class="spacer"></span>${exportButtons("roster")}
    </div>
    <div class="stat-row"><div><b>${live.length}<small>/${cap}</small></b>已佔名額／總名額</div><div><b>${live.filter(r => r.status === "confirmed").length}</b>報名成功</div>${KIND_OPTS.map(([k, l]) => `<div><b>${n(k)}</b>${l}</div>`).join("")}<div><b>${held.length}</b>待完成</div><div><b>${pending.length}</b>待對帳</div></div>
    <p class="form-hint" style="margin:6px 0 10px">對帳：請核對銀行入帳金額、匯款時間及末五碼，再按「確認收款」。確認後才會完成報名並排入寄信佇列。「保留名額・待完成」超過 ${HOLD_HOURS} 小時會自動取消並釋出名額，不用手動處理。</p>
    ${editableTable("registrations", cols, rows, { empty: rosterState.pendingOnly ? "沒有待對帳 🎉" : "還沒有人報名", rowClass: r => r.status === "cancelled" ? "muted" : r.status === "reviewing" ? "review" : r.status === "held" ? "held" : "" })}

    ${waitlistPanel(c)}
    ${c.mode === "lottery" ? lotteryPanel(c) : ""}

    <div class="two-col" style="margin-top:18px">
      <form id="add-reserved" class="sub-panel">
        <h4>新增內定人選</h4>
        <div class="field-grid">
          <div><label for="reserved-name">姓名</label><input id="reserved-name" name="name" required></div><div><label for="reserved-sid">學號</label><input id="reserved-sid" name="sid"></div>
          <div><label for="reserved-dept">系級</label><input id="reserved-dept" name="dept"></div>
          <div><label for="reserved-sessionId">場次</label><select id="reserved-sessionId" name="sessionId">${sessOpts.map(([v, l]) => `<option value="${v}" ${rosterState.session === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></div>
        </div>
        <button class="btn-sm dark" type="submit" style="margin-top:10px">＋ 加入名單</button>
      </form>
      <div class="sub-panel">
        <h4>自動分組</h4>
        <p class="form-hint">${siteCopy("signup","grouped")}</p>
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:end;margin-top:8px"><div><label for="group-size">每組人數上限</label><input type="number" id="group-size" min="2" max="20" value="4" style="width:6em"></div>
          <button class="btn-sm caramel" data-group type="button">產生分組</button>
          <button class="btn-sm" data-signin type="button">🖨 簽到表</button></div>
        <p class="form-hint" style="margin-top:6px">分好組後按「簽到表」，先在畫面上顯示 A4 簽到表，確認後再下載 PDF（每個場次一頁，上面的場次篩選選「全部」就一次產生所有場次）。</p>
        <div id="group-notes"></div>
      </div>
    </div>
  </div>`;

  bindTables(box, {
    onEdit: (t, id, k, v) => {
      // 幹部手動改回「保留名額」：重新給 24 小時；改成其他狀態就不再算逾期取消
      if (t === "registrations" && k === "status") { Store.update("registrations", id, { status: v, cancelReason: "", ...(v === "held" ? { createdAt: new Date().toISOString() } : {}) }); return false; }
      if (t !== "sessions") return true;
      const s = c.sessions.find(x => x.id === id); s[k] = v; Store.save(); return false;
    },
    onDelete: (t, id) => {
      if (t !== "sessions") return true;
      if (activeRegs().some(r => r.sessionId === id)) return "這個場次已經有人報名，請先把他們換到其他場次";
      if (c.sessions.length <= 1) return "至少要留一個場次；要改時間請直接修改這個場次";
      c.sessions = c.sessions.filter(s => s.id !== id); Store.save(); return false;
    },
    after: k => { if (["delete", "capacity", "date", "time", "status", "sessionId", "kind"].includes(k)) rerender(); },
  });
  box.querySelector("[data-edit]").addEventListener("click", () => openEditor({
    title: "編輯社課資訊", fields: CLASS_FIELDS, value: c,
    onSave: v => { Object.assign(c, v); Store.save(); if (!storageOk()) return false; rerender(); },
    onDelete: () => {
      if (all.some(r => r.status !== "cancelled")) { toast("已經有人報名，請先取消所有報名再刪除"); return; }
      const d = Store.all("classes"); d.splice(d.indexOf(c), 1); Store.save(); go("event.html");
    },
  }));
  box.querySelectorAll("[data-reconcile]").forEach(button => button.addEventListener("click", async () => {
    const r = Store.get("registrations", button.closest("tr").dataset.id);
    if (!r || r.status !== "reviewing" || !(r.fee > 0)) return;
    if (!confirm(`確認已收到 ${r.name} 的 NT${r.fee}？\n末五碼 ${r.last5}　匯款時間 ${fmtTransfer(r.transferAt)}\n確認後將完成報名並寄送成功通知。`)) return;
    button.disabled = true;
    try {
      const ok = await Api.confirmPayment(r);
      rerender();
      toast(ok ? "已確認收款，報名成功" : "資料有變動，請重新核對");
    } catch {
      button.disabled = false;
      toast("無法確認對帳結果，請重新整理後核對");
    }
  }));
  box.querySelector("[data-add-session]").addEventListener("click", () => {
    box.querySelector("[data-edit]").click();
    if (c.sessions.length) document.querySelector(".modal [data-more-slot]").click();
  });
  box.addEventListener("change", e => {
    if (e.target.dataset.f === "session") { rosterState.session = e.target.value; rerender(); }
    if (e.target.dataset.f === "pending") { rosterState.pendingOnly = e.target.checked; rerender(); }
  });
  box.addEventListener("click", e => {
    const fname = () => `參與名單_${c.title}${rosterState.session !== "all" ? "_" + fmtDate(c.sessions.find(s => s.id === rosterState.session).date, false).replace("/", "-") : ""}`;
    const exp = rows.filter(r => r.status !== "cancelled");
    if (e.target.closest("[data-copy]")) copySheet(cols, exp);
    if (e.target.closest("[data-export]")) downloadSheet(fname(), cols, exp);
    if (e.target.closest("[data-signin]")) {
      const sess = c.sessions.filter(s => rosterState.session === "all" || s.id === rosterState.session);
      const sheets = sess.map(s => ({ title: `${fmtDate(s.date)} ${s.time || ""} ${c.title}`.replace(/\s+/g, " "), groups: groupsOf(activeRegs().filter(r => r.classId === c.id && r.sessionId === s.id && r.status === "confirmed")) }))
        .filter(x => x.groups.length);
      if (!sheets.some(x => x.groups.some(g => g.label !== "未分組"))) { toast("還沒有分組，請先按「產生分組」"); return; }
      const name = `簽到表_${c.title}${sess.length === 1 ? "_" + fmtDate(sess[0].date, false).replace("/", "-") : ""}`;
      signinPages(sheets).then(pages => showSignin(pages, name)).catch(() => toast("產生失敗，請再試一次"));
    }
    if (e.target.closest("[data-group]")) {
      const size = +box.querySelector("#group-size").value || 4, notes = [];
      c.sessions.filter(s => rosterState.session === "all" || s.id === rosterState.session).forEach(s => {
        const regs = activeRegs().filter(r => r.classId === c.id && r.sessionId === s.id && r.status === "confirmed");
        const res = Grouping.makeGroups(regs.map(r => ({ id: r.sid || r.id, name: r.name, friends: r.friends, _id: r.id })), { groupSize: size });
        res.groups.forEach((g, i) => g.forEach(p => Store.update("registrations", p._id, { group: String(i + 1) })));
        res.notes.forEach(x => notes.push(`${sessLabel(s)}：${x}`));
      });
      toast("分組完成");
      rerender();
      if (notes.length) $("#group-notes").innerHTML = `<ul class="note-list">${notes.map(x => `<li>${esc(x)}</li>`).join("")}</ul>`;
    }
  });
  box.querySelectorAll("[data-promote]").forEach(b => b.addEventListener("click", async () => {
    const w = Store.get("waitlist", b.dataset.promote);
    const u = w && Store.get("users", w.userId);
    if (!u || w.status !== "waiting") return toast("候補名單已變更，請重新整理");
    if (feeFor(c, effectiveRole(u)) > 0 && !bankReady()) return toast("請先完成收款設定");
    const panel = b.closest(".sub-panel");
    if (!confirm(`確定遞補 ${u.name}（${u.sid}）至 ${panel.querySelector("b").textContent}？\n系統將保留名額 ${HOLD_HOURS} 小時並自動寄送通知信。`)) return;
    panel.querySelectorAll("[data-promote]").forEach(btn => btn.disabled = true);
    try {
      const r = await Api.staffPromote(w.sessionId, w.id);
      const errors = { session_over: "這個場次已結束，不能遞補", full: "這個場次已額滿", not_waiting: "此人已不在候補名單", already_registered: "此人已有報名紀錄", forbidden: "沒有遞補權限" };
      await refreshSeats(c);
      rerender();
      toast(r.ok ? `已遞補 ${r.name}，系統將自動寄送通知信` : errors[r.code] || "無法確認遞補結果，請重新整理查看名單");
    } catch {
      toast("無法確認遞補結果，請重新整理查看名單");
    }
  }));
  const runLot = box.querySelector("[data-run-lottery]");
  if (runLot) runLot.addEventListener("click", async () => {
    if (!bankReady() && Store.all("lottery").some(entry => {
      if (entry.classId !== c.id || entry.result !== "pending" || !openSessions(c).some(s => s.id === entry.sessionId)) return false;
      const u = Store.get("users", entry.userId);
      return feeFor(c, u ? effectiveRole(u) : "general") > 0;
    })) return toast("請先完成收款設定");
    if (runLot.dataset.sure !== "1") { runLot.dataset.sure = "1"; runLot.textContent = "確定執行抽籤？再按一次"; return; }
    runLot.disabled = true;
    const r = await Api.staffRunLottery(c.id);
    toast(`抽籤完成：抽中 ${r.won} 人、未抽中 ${r.lost} 人（之後會自動寄信通知）`);
    rerender();
  });
  box.querySelector("#add-reserved").addEventListener("submit", e => {
    e.preventDefault();
    const f = e.target, sid = f.sid.value.trim();
    const u = sid && Store.all("users").find(x => x.sid.toUpperCase() === sid.toUpperCase());
    Store.insert("registrations", { classId: c.id, sessionId: f.sessionId.value, userId: u ? u.id : null, name: f.name.value.trim(), sid, dept: f.dept.value.trim() || (u ? u.dept : ""),
      email: u ? u.email : "", kind: "reserved", friends: "", last5: "", status: "confirmed", group: "" });
    toast(`已加入 ${f.name.value.trim()}`); rerender();
  });
}

function waitlistPanel(c) {
  const rows = Store.all("waitlist").filter(w => w.classId === c.id && w.status === "waiting");
  if (!rows.length) return `<h4 class="staff-h">候補名單</h4><p class="form-hint">目前沒有人候補。額滿後報名的人可以加入候補，名額釋出後在這裡手動遞補。</p>`;
  return `<h4 class="staff-h">候補名單（${rows.length}）</h4>
    <p class="form-hint" style="margin-bottom:8px">有候補者時，釋出的名額不開放直接報名。請選擇要遞補的成員。確認後系統會自動寄信，並保留名額 ${HOLD_HOURS} 小時。</p>
    <div class="wait-grid">${c.sessions.map(s => {
      const q = rows.filter(w => w.sessionId === s.id).map(w => ({ w, u: Store.get("users", w.userId) })).filter(x => x.u)
        .sort((a, b) => a.w.createdAt.localeCompare(b.w.createdAt));
      const disabled = s.date < TODAY ? "場次已結束" : remaining(s) <= 0 ? "沒有空位" : "";
      return `<div class="sub-panel"><b>${sessionSummary(s)}</b>　剩 ${remaining(s)} 位・候補 ${q.length} 人
        <ul class="wait-list">${q.map(({ w, u }) => `<li><span>${esc(u.name)} <span class="badge role-${ROLE[u.role].cls}">${ROLE[u.role].label}</span><br><small>${esc(u.sid)}</small></span>
          <button class="btn-sm dark" type="button" data-promote="${esc(w.id)}" aria-label="遞補 ${esc(u.name)} ${esc(u.sid)}" ${disabled ? `disabled title="${disabled}"` : ""}>遞補</button></li>`).join("") || "<li class='form-hint'>沒有人</li>"}</ul></div>`;
    }).join("")}</div>`;
}
function lotteryPanel(c) {
  const entries = Store.all("lottery").filter(e => e.classId === c.id);
  const activeIds = new Set(openSessions(c).map(s => s.id));
  const pending = entries.filter(e => e.result === "pending" && activeIds.has(e.sessionId)).length;
  return `<h4 class="staff-h">抽籤（登記 ${entries.length} 人）</h4>
    <div class="sub-panel">${c.sessions.map(s => `${fmtDate(s.date)}：登記 ${entries.filter(e => e.sessionId === s.id).length} 人／名額 ${s.capacity}`).join("<br>")}
      <p class="form-hint" style="margin:8px 0">報名截止後按「執行抽籤」：每個場次依身分順序（學期社員 → 單堂社員 → 非社員），同一級隨機抽，抽到名額滿為止。抽中的人會先保留名額，再自己完成報名（付費的要匯款）。</p>
      ${pending ? `<button class="btn-sm caramel" data-run-lottery type="button">執行抽籤（${pending} 人待抽）</button>` : `<span class="form-hint">${entries.length ? "沒有可抽籤的未結束場次" : "還沒有人登記"}</span>`}
    </div>`;
}

/* ---------- 社員管理頁 ---------- */
const memberState = { q: "", role: "all" };
const DELETE_USER_HINT = "只能刪除非社員，請先把身分組改成「非社員」再刪除";
const DEMO_USER_HINT = "預覽切換身分用的帳號，身分組固定、不能刪除";
let memberCtx = {};
const STAFF_JOBS = [["content", "內容編輯"], ["operations", "社務管理"], ["both", "兼任兩者"]];
function editStaffJob(user, directory) {
  const current = directory[user.id];
  const jobs = user.role === "staff"
    ? [...STAFF_JOBS, ...ROLE_OPTS.slice(1).map(([role, name]) => [role, "卸任並轉為" + name])]
    : STAFF_JOBS;
  openEditor({
    title: "幹部任免 · " + user.name + "（" + (user.sid || user.email) + "）",
    fields: [
      { key: "action", label: "職務或卸任後身分", type: "select", options: jobs,
        hint: "內容編輯可管理公告與相簿。社務管理可查看會員個資、對帳及管理報名。兼任者也沒有任免權。" },
      { key: "title", label: "幹部職稱", hint: "限 40 字。卸任會清空職稱，繳費紀錄保留。" },
    ],
    value: { action: current || "content", title: user.staffTitle || "" },
    saveLabel: "確認變更",
    onSave: ({ action, title }) => {
      if ([...title].length > 40) { toast("職稱最多 40 字"); return false; }
      if (!confirm(`確認將 ${user.name}（${user.sid || user.email}）設定為「${optLabel(jobs, action)}」？`)) return false;
      submitStaffJob({ id: user.id, role: user.role }, action, title);
    },
  });
}
async function submitStaffJob(user, action, title) {
  try {
    if (!await Store.flush()) return toast("請先確認名單變更已儲存");
    const result = await Api.setStaff(user, action, title);
    if (result.ok) return location.reload();
    toast(({ forbidden: "請使用有任免權的社團帳號", stale: "身分已變更，請重新整理名單", invalid: "請檢查職務與職稱" })[result.code] || "任免失敗，請重新整理確認");
  } catch { toast("無法確認任免結果，請重新整理名單"); }
}
function renderMembers() {
  const root = $("#members");
  if (!isStaff()) {
    root.innerHTML = `<div class="notice-box"><h3>這裡是幹部專用頁面</h3><p>只有幹部帳號可以進入。</p><p class="form-hint" style="margin-top:8px">預覽版：用左下角「預覽身分」切換成「幹部」。</p></div>`;
    return;
  }
  const rerender = () => { const y = scrollY; renderMembers(); scrollTo(0, y); };
  const users = Store.all("users");
  const directory = Store.live && Api.getStaffDirectory?.();
  const count = r => users.filter(u => u.role === r).length;
  const ucols = [
    { key: "name", label: "姓名", width: "6em" }, { key: "sid", label: "學號", width: "8em" }, { key: "dept", label: "系級", width: "6em" },
    { key: "email", label: "Email（Google 帳號）", width: "14em" },
    { key: "role", label: "身分組", type: "select", options: Store.live ? ROLE_OPTS.filter(([v]) => v !== "staff") : ROLE_OPTS,
      readOnly: r => Store.live && r.role === "staff", text: r => optLabel(ROLE_OPTS, r.role), locked: u => Store.isDemoUser(u) && DEMO_USER_HINT },
    { key: "staffTitle", label: "幹部職稱", width: "5em" },
  ];
  const urows = users.filter(u => (memberState.role === "all" || u.role === memberState.role) &&
    (!memberState.q || [u.name, u.sid, u.dept, u.email].join(" ").toLowerCase().includes(memberState.q.toLowerCase())));
  const inRound = ["open", "closed"].includes(roundState()) || isReconciling();

  root.innerHTML = `
    <div class="stat-row">${ROLE_OPTS.map(([r, l]) => `<div><b>${count(r)}</b>${l}</div>`).join("")}</div>
    ${inRound ? `<div class="notice-box" style="max-width:none;text-align:left">學期社員名單還沒定案：下面顯示的是「上次定案的身分組」，但幹部以外的人報名時一律算非社員，定案後才更新。</div>` : ""}
    <p class="form-hint" style="margin:10px 0">學期社員申請、匯回抽選結果、公布結果和學期社費對帳，都在 <a href="membership.html" style="text-decoration:underline">成為社員</a> 頁。這裡可以個別修改某個人的身分組或資料。</p>
    <p class="form-hint" style="margin:0 0 10px">只能刪除「非社員」的帳號。${directory ? "使用名單中的「任命」或「調整／卸任」管理幹部。" : "僅限社團帳號任免幹部。"}</p>
    <div class="admin-toolbar">
      <input class="search" aria-label="搜尋姓名、學號、系級" placeholder="搜尋姓名、學號、系級" value="${esc(memberState.q)}" data-f="q">
      <select data-f="role"><option value="all">全部身分</option>${ROLE_OPTS.map(([v, l]) => `<option value="${v}" ${memberState.role === v ? "selected" : ""}>${l}</option>`).join("")}</select>
      <span class="spacer"></span>${exportButtons("users")}
    </div>
    ${editableTable("users", directory ? [{ label: "幹部任免", html: u => u.id === currentUser().id ? "社團帳號" :
      `<button type="button" class="btn-sm" data-job="${esc(u.id)}">${u.role === "staff" ? "調整／卸任" : "任命"}</button>${directory[u.id] ? `<div class="form-hint">${esc(optLabel(STAFF_JOBS, directory[u.id]))}</div>` : ""}` }, ...ucols] : ucols, urows, { empty: "找不到符合的人", canDelete: u => u.role === "general" && !Store.isDemoUser(u), deleteHint: u => Store.isDemoUser(u) ? DEMO_USER_HINT : DELETE_USER_HINT })}
    ${Store.live ? "" : `<p class="form-hint" style="text-align:center;margin-top:30px">預覽版資料只存在這個瀏覽器。<button class="view-more" id="reset-db" type="button">重設成範例資料</button></p>`}`;
  memberCtx = { ucols, urows };

  if (root._bound) return;
  root._bound = true;
  bindTables(root, {
    // 學號：格式（1 個大寫英文字母＋9 位數字）、不能和別人重複
    onEdit: (t, id, k, v) => {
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
    if (job && directory) {
      const user = Store.all("users").find(u => u.id === job.dataset.job);
      if (user && user.id !== currentUser().id) editStaffJob(user, directory);
      return;
    }
    const cp = e.target.closest("[data-copy]"), ex = e.target.closest("[data-export]");
    if (cp || ex) { const m = memberCtx; cp ? copySheet(m.ucols, m.urows) : downloadSheet(`會員名單_${TODAY}`, m.ucols, m.urows); }
    if (e.target.closest("#reset-db")) { Store.reset(); toast("已重設"); rerender(); }
  });
}

/* ---------- 掛到各頁 ---------- */
Object.keys(STAFF_HOOKS).forEach(k => {
  const orig = PAGES[k];
  PAGES[k] = function () {
    if (orig) orig();
    const area = ["event", "event-detail", "members"].includes(k) ? "operations" : "content";
    if (k === "members" || isStaff(area)) STAFF_HOOKS[k]();
  };
});
