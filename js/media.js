/* =========================================================
   上傳檔案處理與版面適配
   支援：PNG、JPEG、WebP、GIF（取第一格）、PDF（每一頁轉成圖片）
   - 上傳時自動縮小、壓縮：長邊最多 1920px、依大小調整 WebP 品質（瀏覽器不支援 WebP 時用 JPEG／PNG）
   - PDF 用 pdf.js（js/vendor）把每一頁畫成圖片，最多 PDF_MAX_PAGES 頁
   - 顯示時依「框架比例」自動適配：
       圖片比例跟框架接近 → 填滿裁切
       差太多（例如直式海報放進橫式卡片）→ 完整顯示，空白處用同一張圖的模糊背景補滿
   預覽版存在瀏覽器（空間有限）；正式版只把處理後的圖片放在 Supabase Storage。
   ========================================================= */

const Media = (function () {
  const ACCEPT = "image/png,image/jpeg,image/webp,image/gif,application/pdf,.pdf";
  const SPEC = { max: 1920, quality: 0.82, pdfWidth: 1400, pdfMaxPages: 15 };

  /* 框架規格：網站上每種位置用的比例 */
  const FRAMES = {
    card: 4 / 3,     // 卡片縮圖（相簿、日誌）
    recipe: 210 / 297, // 直式 A4 食譜
    square: 1,       // 社課詳細頁封面
    banner: 16 / 7,  // 首頁輪播
    photo: 4 / 3,    // 相簿照片格
  };

  const loadImage = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });

  function hasAlpha(ctx, w, h) {
    const d = ctx.getImageData(0, 0, w, h).data;
    const step = Math.max(4, Math.floor(d.length / 4 / 20000)) * 4;
    for (let i = 3; i < d.length; i += step) if (d[i] < 250) return true;
    return false;
  }

  function draw(source, w, h) {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const ctx = c.getContext("2d");
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source, 0, 0, w, h);
    return c;
  }
  // 大圖分次減半再縮到目標尺寸，一次縮太多細節容易出現鋸齒
  function toCanvas(source, sw, sh, max) {
    const k = Math.min(1, max / Math.max(sw, sh));
    const w = Math.max(1, Math.round(sw * k)), h = Math.max(1, Math.round(sh * k));
    let cur = source, cw = sw, ch = sh;
    while (cw / 2 >= w && ch / 2 >= h) { cw = Math.round(cw / 2); ch = Math.round(ch / 2); cur = draw(cur, cw, ch); }
    return draw(cur, w, h);
  }

  // 優先用 WebP（同畫質檔案較小）；瀏覽器不支援時退回 PNG（透明圖）或 JPEG
  function encode(c, keepAlpha) {
    const webp = c.toDataURL("image/webp", SPEC.quality);
    if (webp.startsWith("data:image/webp")) return webp;
    if (keepAlpha && hasAlpha(c.getContext("2d"), c.width, c.height)) return c.toDataURL("image/png");
    // JPEG 沒有透明度，先墊白底
    const j = document.createElement("canvas");
    j.width = c.width; j.height = c.height;
    const ctx = j.getContext("2d");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, j.width, j.height); ctx.drawImage(c, 0, 0);
    return j.toDataURL("image/jpeg", SPEC.quality);
  }

  async function fromImage(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = await loadImage(url);
      let c = toCanvas(img, img.naturalWidth, img.naturalHeight, SPEC.max);
      let src = encode(c,true);
      if (src.length > 640*1024 && src.startsWith("data:image/webp")) {
        const small = toCanvas(c,c.width,c.height,1600);
        const compact = small.toDataURL("image/webp",0.74);
        if (compact.length < src.length) { src = compact; c = small; }
      }
      return [{ type: "image", src, w: c.width, h: c.height, name: file.name, caption: "" }];
    } finally { URL.revokeObjectURL(url); }
  }

  let pdfjs = null;
  async function loadPdfJs() {
    if (pdfjs) return pdfjs;
    const base = new URL("js/vendor/", document.baseURI).href;
    pdfjs = await import(base + "pdf.min.mjs");
    pdfjs.GlobalWorkerOptions.workerSrc = base + "pdf.worker.min.mjs";
    return pdfjs;
  }

  async function fromPdf(file, onProgress) {
    const lib = await loadPdfJs();
    const doc = await lib.getDocument({ isEvalSupported: false, useWasm: false, data: new Uint8Array(await file.arrayBuffer()) }).promise;
    const pages = Math.min(doc.numPages, SPEC.pdfMaxPages);
    const out = [];
    for (let p = 1; p <= pages; p++) {
      onProgress && onProgress(`${file.name}：第 ${p}/${pages} 頁`);
      const page = await doc.getPage(p);
      const vp1 = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: SPEC.pdfWidth / vp1.width });
      const c = document.createElement("canvas");
      c.width = Math.round(vp.width); c.height = Math.round(vp.height);
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      out.push({ type: "image", src: encode(c, false), w: c.width, h: c.height, name: file.name, caption: "", pdf: { name: file.name, page: p, pages: doc.numPages } });
    }
    if (doc.numPages > pages) out[out.length - 1].note = `PDF 共 ${doc.numPages} 頁，只顯示前 ${pages} 頁`;
    return out;
  }

  /* 把選到的檔案轉成網站用的圖片；回傳 { items, errors } */
  async function fromFiles(files, onProgress) {
    const items = [], errors = [];
    for (const f of files) {
      const isPdf = f.type === "application/pdf" || /\.pdf$/i.test(f.name);
      try {
        onProgress && onProgress(`處理 ${f.name}…`);
        if (isPdf) items.push(...await fromPdf(f, onProgress));
        else if (/^image\//.test(f.type)) items.push(...await fromImage(f));
        else errors.push(`${f.name}：不支援的格式（請用 PNG、JPEG 或 PDF）`);
      } catch (e) {
        errors.push(/heic|heif/i.test(f.name) ? `${f.name}：iPhone 的 HEIC 格式請先轉成 JPEG` : `${f.name}：無法讀取`);
      }
    }
    return { items, errors };
  }

  /* 依框架比例自動適配 */
  function fitMode(item, ratio) {
    if (!item.w || !item.h) return "cover";
    return Math.abs(Math.log((item.w / item.h) / ratio)) < Math.log(1.25) ? "cover" : "contain";
  }
  // 僅允許網站相對路徑、HTTPS 圖片及本機預覽的點陣圖。
  const privateUrls = new Map();
  function setPrivateUrl(path, url) {
    privateUrls.set("private:" + path, url);
  }
  function imageAttr(value) {
    if (typeof value === "string" && value.startsWith("private:")) value = privateUrls.get(value);
    const src = String(value ?? "").trim();
    if (/^data:image\/(?:png|jpeg|webp|gif);base64,[a-z0-9+/]+=*$/i.test(src)) return src;
    if (!src || /[\x00-\x1f\\]/.test(src) || src.startsWith("//")) return "data:,";
    if (/^[a-z][a-z0-9+.-]*:/i.test(src) && !/^https:\/\//i.test(src)) return "data:,";
    return esc(src);
  }
  async function thumbnail(item) {
    if (!item.src.startsWith("data:image/") || item.src.length < 192*1024 || Math.max(item.w,item.h)<=600) return;
    const img = await loadImage(item.src);
    const canvas = toCanvas(img,img.naturalWidth,img.naturalHeight,560);
    const src = encode(canvas,true);
    if (src.length < item.src.length/3) return src;
  }
  function frame(item, frameName = "card", extraClass = "") {
    const source = frameName!=="square" && item.thumb && !String(item.src).startsWith("private:") ? item.thumb : item.src;
    const ratio = FRAMES[frameName] || frameName;
    const mode = frameName === "recipe" ? "paper" : fitMode(item, ratio);
    const alt = frameName === "recipe" ? "食譜封面" : esc(item.caption || item.name || "");
    return `<div class="frame fit-${mode} ${extraClass}" style="aspect-ratio:${ratio}">
      ${mode === "contain" ? `<img class="frame-bg" loading="lazy" decoding="async" src="${imageAttr(source)}" alt="" aria-hidden="true">` : ""}
      <img class="frame-img" decoding="async" src="${imageAttr(source)}" alt="${alt}" loading="lazy"></div>`;
  }

  /* 文章裡的附件：圖片照原比例；同一份 PDF 的頁面排成一疊紙 */
  function gallery(items, { hideFileName = false } = {}) {
    if (!items || !items.length) return "";
    const blocks = [];
    items.forEach((it, i) => {
      const last = blocks[blocks.length - 1];
      if (it.pdf && last && last.pdf === it.pdf.name) last.items.push([it, i]);
      else blocks.push({ pdf: it.pdf ? it.pdf.name : null, items: [[it, i]] });
    });
    return `<div class="media-gallery">${blocks.map(b => b.pdf
      ? `<div class="pdf-block"><div class="pdf-head">${hideFileName ? "" : `<span class="pdf-name">📄 ${esc(b.pdf)}</span>`}<span class="pdf-pages">${b.items.length} 頁</span></div>
          ${b.items.map(([it, i]) => `<figure class="pdf-page" data-i="${i}"><img src="${imageAttr(it.src)}" alt="${hideFileName ? "食譜" : esc(b.pdf)} 第 ${esc(it.pdf.page)} 頁" loading="lazy"></figure>`).join("")}
          ${b.items[b.items.length - 1][0].note ? `<p class="form-hint">${esc(b.items[b.items.length - 1][0].note)}</p>` : ""}</div>`
      : b.items.map(([it, i]) => `<figure class="media-img ${it.h > it.w * 1.15 ? "portrait" : ""}" data-i="${i}"><img src="${imageAttr(it.src)}" alt="${esc(it.caption || it.name || "")}" loading="lazy">${it.caption ? `<figcaption>${esc(it.caption)}</figcaption>` : ""}</figure>`).join("")
    ).join("")}</div>`;
  }

  function hasRecipePdf(items) {
    return Array.isArray(items) && items.length > 0 && items.every(it => it?.src && it.pdf?.name);
  }

  return { hasRecipePdf, thumbnail, setPrivateUrl, imageAttr, ACCEPT, SPEC, FRAMES, fromFiles, frame, gallery, fitMode };
})();

/* 封面：有上傳圖片就用第一張，沒有就保留空白 */
function coverHTML(obj, frameName = "card") {
  const m = (obj.media && obj.media[0]) || (obj.photos && obj.photos[0]);
  return m ? Media.frame(m, frameName) : `<div class="frame-art ${esc(obj.tone || "t-cream")}" style="aspect-ratio:${Media.FRAMES[frameName] || frameName}"></div>`;
}
