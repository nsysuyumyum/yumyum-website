/* =========================================================
   共用：頁首、頁尾、插圖、各頁面內容渲染
   ========================================================= */

const NAV = [
  { href: "index.html", en: "HOME", zh: "首頁", key: "home" },
  { href: "news.html", en: "NEWS", zh: "最新公告", key: "news" },
  { href: "event.html", en: "EVENT", zh: "社課活動", key: "event" },
  { href: "gallery.html", en: "GALLERY", zh: "活動相簿", key: "gallery" },
  { href: "recipe.html", en: "RECIPE", zh: "食譜", key: "recipe" },
  { href: "membership.html", en: "MEMBERSHIP", zh: "成為社員", key: "membership" },
  { href: "about.html", en: "ABOUT", zh: "關於我們", key: "about" },
];

const NEWS_TYPE = { class: "社課", event: "活動", member: "社員", notice: "公告" };
const WEEK = ["日", "一", "二", "三", "四", "五", "六"];
const MONTH = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/* ---------- 手繪風甜點插圖（線條用 currentColor） ---------- */
const ART = {
  cookie: `<svg viewBox="0 0 120 120" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><circle cx="60" cy="62" r="38"/><path d="M38 34c-6-10-2-18 6-16 5 1 7 8 4 13M82 34c6-10 2-18-6-16-5 1-7 8-4 13"/><circle cx="48" cy="58" r="3.5" fill="currentColor"/><circle cx="72" cy="58" r="3.5" fill="currentColor"/><ellipse cx="60" cy="72" rx="9" ry="6"/><path d="M57 70h6"/><path d="M60 92c-8 0-12 6-8 10M86 84c8 4 10 12 4 16" stroke-dasharray="2 6"/></svg>`,
  puff: `<svg viewBox="0 0 120 120" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M22 74c-4-20 12-36 26-32 6-14 30-14 34 2 14-2 24 14 18 30"/><path d="M18 74h84c0 12-16 20-42 20S18 86 18 74z"/><path d="M36 60c6-4 14-4 18 0M62 54c6-3 12-2 16 2"/><path d="M60 26c0-6 4-8 4-12M48 30c-2-4 0-8 2-10M72 30c2-4 0-8-2-10" stroke-dasharray="1 5"/></svg>`,
  tiramisu: `<svg viewBox="0 0 120 120" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M18 44l84 0-6 52H24z"/><path d="M20 60h80M22 76h76"/><path d="M30 44c2-6 10-6 12 0M54 44c2-6 10-6 12 0M78 44c2-6 10-6 12 0"/><g fill="currentColor" stroke="none"><circle cx="34" cy="52" r="1.6"/><circle cx="50" cy="50" r="1.6"/><circle cx="66" cy="53" r="1.6"/><circle cx="84" cy="51" r="1.6"/><circle cx="42" cy="68" r="1.6"/><circle cx="76" cy="68" r="1.6"/></g><path d="M70 22l14 10-6 4" /></svg>`,
  tart: `<svg viewBox="0 0 120 120" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M16 66h88l-8 22H24z"/><path d="M24 88c4 4 8-4 12 0s8-4 12 0 8-4 12 0 8-4 12 0 8-4 12 0 8-4 8 0"/><path d="M24 66c-2-14 8-20 14-18 2-10 16-14 22-6 6-8 20-4 22 6 8-2 16 4 14 18"/><path d="M40 56c4-3 8-3 12 0M64 52c4-3 8-3 12 0"/><circle cx="86" cy="30" r="12"/><path d="M86 18v24M74 30h24M78 22l16 16M94 22L78 38"/></svg>`,
  brownie: `<svg viewBox="0 0 120 120" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M22 50l38-16 38 16v32L60 98 22 82z"/><path d="M22 50l38 16 38-16M60 66v32"/><path d="M30 58c4 4 8 2 10 6M44 66c2 4 6 4 8 8M70 72c4-2 6-6 10-6M82 64c3-3 6-4 10-6"/><path d="M40 46l6 2M58 42l6-2M72 48l6-2"/></svg>`,
  ball: `<svg viewBox="0 0 120 120" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="60" cy="96" rx="40" ry="8"/><path d="M26 80a34 34 0 1 1 68 0"/><path d="M26 80c10 6 58 6 68 0"/><path d="M44 72c4-12 28-12 32 0-8 6-24 6-32 0z"/><path d="M50 70l4-4M58 68l2-5M66 70l3-4" /><path d="M40 40c4-4 10-6 14-4"/></svg>`,
  basque: `<svg viewBox="0 0 120 120" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M18 52c8-14 76-14 84 0v30c-8 12-76 12-84 0z"/><path d="M18 52c8 12 76 12 84 0"/><path d="M28 50c6-4 14-2 18 2M56 44c6-2 12 0 16 4M78 50c4-2 10 0 14 4" stroke-width="4"/><path d="M60 64l30 14M60 64l-30 14" stroke-dasharray="2 5"/><path d="M30 30c0-6 4-8 4-12M60 26c0-6 4-8 4-12M88 30c0-6 4-8 4-12" stroke-dasharray="1 5"/></svg>`,
  eggtart: `<svg viewBox="0 0 120 120" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M16 56l12 34h64l12-34z"/><path d="M28 90l-4-34M40 90l-4-34M52 90l-2-34M68 90l2-34M80 90l4-34M92 90l4-34" stroke-width="2"/><ellipse cx="60" cy="56" rx="44" ry="10"/><ellipse cx="60" cy="54" rx="34" ry="6"/><circle cx="48" cy="53" r="3" fill="currentColor"/><circle cx="70" cy="55" r="2.4" fill="currentColor"/></svg>`,
  whisk: `<svg viewBox="0 0 120 120" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M60 14v30"/><rect x="54" y="8" width="12" height="40" rx="6"/><path d="M60 48c-22 10-24 52 0 60 24-8 22-50 0-60z"/><path d="M60 48c-10 12-10 48 0 60 10-12 10-48 0-60z"/><path d="M60 48v60"/></svg>`,
  cupcake: `<svg viewBox="0 0 120 120" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M30 64h60l-8 36H38z"/><path d="M44 64l4 36M60 64v36M76 64l-4 36"/><path d="M26 64c-6-14 8-24 18-18 0-14 32-14 32 0 10-6 24 4 18 18z"/><circle cx="60" cy="26" r="6"/><path d="M60 20c2-6 6-8 10-8"/></svg>`,
};

function art(name) { return ART[name] || ART.cupcake; }

/* ---------- 頁首 / 頁尾 ---------- */
function accountLinks() {
  const u = typeof currentUser === "function" ? currentUser() : null;
  if (!u) return `<a href="login.html" class="btn-pill solid">LOGIN</a>`;
  const role = { staff: "幹部", member: "學期社員", single: "單堂社員", general: "非社員" }[u.role] || "";
  return `<a href="profile.html" class="btn-pill solid user-pill">PROFILE<span>${role}</span></a>`;
}

function renderHeader() {
  const el = document.getElementById("site-header");
  if (!el) return;
  const page = document.body.dataset.page;
  const logo = SITE.logo ? `<img src="${SITE.logo}" alt="${SITE.fullName}">` : art("whisk").replace("<svg", '<svg width="30" height="30"');
  el.innerHTML = `
  <header class="site-header">
    <div class="header-bar"><div class="container header-top">
      <a href="index.html" class="logo" aria-label="回到首頁">
        <span class="logo-mark">${logo}</span>
        <span class="logo-text"><strong>${SITE.name}</strong><small>${SITE.fullName}</small></span>
      </a>
      <div class="account-links">
        ${accountLinks()}
        <button class="menu-toggle" aria-label="開啟選單" aria-expanded="false">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>
        </button>
      </div>
    </div></div>
    <nav class="main-nav"><div class="container"><ul>
      ${NAV.map(n => `<li><a href="${n.href}" class="${n.key === page ? "active" : ""}">${n.en}<span>${n.zh}</span></a></li>`).join("")}
    </ul></div></nav>
  </header>
  <svg class="drip" viewBox="0 0 1200 26" preserveAspectRatio="none" aria-hidden="true"><path fill="currentColor" d="M0 0h1200v8c-30 0-30 14-50 14s-18-14-46-14-24 10-52 10-30-10-60-10-26 18-50 18-26-18-56-18-30 8-60 8-28-8-58-8-24 16-48 16-26-16-56-16-30 10-58 10-26-10-54-10-28 14-52 14-24-14-56-14-30 9-60 9-26-9-54-9-26 17-50 17-26-17-58-17-28 10-56 10-28-10-58-10-24 12-48 12S48 8 24 8 0 12 0 12z"/></svg>`;

  const toggle = el.querySelector(".menu-toggle");
  const nav = el.querySelector(".main-nav");
  // 上半（Logo、登入）固定在最上面；手機版打開的選單接在固定列下方
  const bar = el.querySelector(".header-bar");
  const setBarH = () => document.documentElement.style.setProperty("--bar-h", `${bar.offsetHeight}px`);
  setBarH(); addEventListener("resize", setBarH);
  toggle.addEventListener("click", () => {
    setBarH();
    const open = nav.classList.toggle("open");
    toggle.setAttribute("aria-expanded", open);
  });
}

function renderFooter() {
  const el = document.getElementById("site-footer");
  if (!el) return;
  el.innerHTML = `
  <footer class="site-footer">
    <svg class="drip" viewBox="0 0 1200 26" preserveAspectRatio="none" aria-hidden="true"><path fill="currentColor" d="M0 0h1200v8c-30 0-30 14-50 14s-18-14-46-14-24 10-52 10-30-10-60-10-26 18-50 18-26-18-56-18-30 8-60 8-28-8-58-8-24 16-48 16-26-16-56-16-30 10-58 10-26-10-54-10-28 14-52 14-24-14-56-14-30 9-60 9-26-9-54-9-26 17-50 17-26-17-58-17-28 10-56 10-28-10-58-10-24 12-48 12S48 8 24 8 0 12 0 12z"/></svg>
    <div class="container footer-inner">
      <div class="footer-about">
        <a href="index.html" class="logo"><span class="logo-text"><strong>${SITE.name}</strong><small>${SITE.fullName}</small></span></a>
        <p>一起用奶油、麵粉和糖，做出讓人開心的甜點。<br>${SITE.enName}</p>
        <div class="social">
          <a href="${SITE.instagram}" target="_blank" rel="noopener" aria-label="Instagram"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor"/></svg></a>
          <a href="mailto:${SITE.email}" aria-label="Email"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/></svg></a>
        </div>
      </div>
      <div><h4>SUPPORT</h4><ul>
        <li><a href="faq.html">常見問題</a></li><li><a href="mailto:${SITE.email}">聯絡我們</a></li>
        <li><a href="faq.html#privacy">隱私權政策</a></li>
      </ul></div>
    </div>
    <div class="copyright">© ${new Date().getFullYear()} ${SITE.fullName} ${SITE.enName}. All rights reserved.</div>
  </footer>`;
}

/* ---------- 共用元件 ---------- */
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const paras = body => (Array.isArray(body) ? body : String(body || "").split(/\n+/)).filter(x => String(x).trim()).map(p => `<p>${esc(p)}</p>`).join("");
const byDateDesc = (a, b) => String(b.date).localeCompare(String(a.date));
const db = t => (typeof Store !== "undefined" ? Store.all(t) : []);

function newsItem(n) {
  return `<li class="news-item"><a href="news-detail.html?id=${esc(n.id)}">
    <span class="news-date">${esc(n.date)}</span>
    <span class="badge ${esc(n.type)}">${NEWS_TYPE[n.type] || "公告"}</span>
    <span class="news-title">${esc(n.title)}</span>
    <span class="news-arrow">→</span></a></li>`;
}

function albumCard(a) {
  return `<a class="card" href="gallery-detail.html?id=${esc(a.id)}">
    <div class="card-cover">${coverHTML(a)}${(n => n ? `<span class="photo-count">${n} 張</span>` : "")(a.photoCount ?? (a.photos || []).length)}</div>
    <div class="card-body">
      <div class="card-meta"><span>${esc(a.date)}</span></div>
      <h3 class="card-title">${esc(a.title)}</h3>
    </div></a>`;
}

function recipeCard(r) {
  return `<a class="card" href="recipe-detail.html?id=${esc(r.id)}">
    <div class="card-cover">${coverHTML(r)}</div>
    <div class="card-body"><h3 class="card-title">${esc(r.title)}</h3></div></a>`;
}

function blogCard(b) {
  const body = Array.isArray(b.body) ? b.body[0] : String(b.body || "").split("\n")[0];
  return `<a class="card" href="blog-detail.html?id=${esc(b.id)}">
    <div class="card-cover">${coverHTML(b)}</div>
    <div class="card-body">
      <div class="card-meta"><span>${esc(b.date)}</span><span>by ${esc(b.author)}</span></div>
      <h3 class="card-title">${esc(b.title)}</h3>
      <p class="card-text">${esc(body)}</p>
    </div></a>`;
}

function openLightbox(photos, i) {
  const box = document.createElement("div");
  box.className = "lightbox";
  const show = () => { box.innerHTML = `<button class="lb-close" aria-label="關閉">✕</button>${photos.length > 1 ? `<button class="lb-prev" aria-label="上一張">‹</button><button class="lb-next" aria-label="下一張">›</button>` : ""}
    <figure><img src="${Media.imageAttr(photos[i].src)}" alt=""><figcaption>${esc(photos[i].caption || "")}　${i + 1} / ${photos.length}</figcaption></figure>`; };
  const move = d => { i = (i + d + photos.length) % photos.length; show(); };
  const key = e => { if (e.key === "Escape") close(); if (e.key === "ArrowLeft") move(-1); if (e.key === "ArrowRight") move(1); };
  const close = () => { box.remove(); document.removeEventListener("keydown", key); };
  box.addEventListener("click", e => { if (e.target.closest(".lb-prev")) move(-1); else if (e.target.closest(".lb-next")) move(1); else if (!e.target.closest("img")) close(); });
  document.addEventListener("keydown", key);
  show();
  document.body.appendChild(box);
}

function bindMediaLightbox(items) {
  const g = $(".media-gallery");
  if (!g || !items) return;
  g.addEventListener("click", e => {
    const f = e.target.closest("figure[data-i]");
    if (f) openLightbox(items, +f.dataset.i);
  });
}

function getParam(k) { return new URLSearchParams(location.search).get(k); }
function $(sel) { return document.querySelector(sel); }

/* ---------- 各頁面 ---------- */
/* 關於我們：整頁是一段文字。「# 」大標題、「## 」小標題、「- 」清單、**粗體**、[文字](網址)，其他每行一段 */
function aboutText(a) {
  if (a && typeof a.body === "string") return a.body;
  // 舊版是分欄位存的，轉成一段文字
  const lines = t => String(t || "").split("\n").map(x => x.trim()).filter(Boolean);
  const v = a || {};
  return ["# 中山大學 甜點研究社", ...lines(v.intro),
    "## 🧁 我們在做什麼", ...lines(v.activities).map(l => { const [h, ...r] = l.split(/[:：]/); return r.length ? `- **${h}**：${r.join("：")}` : `- ${l}`; }),
    "## 🎫 社員制度", "學期社員、單堂社員、非社員的差別和申請方式，請見 [成為社員](membership.html)。",
    "## 👩‍🍳 幹部介紹", ...lines(v.staff).map(l => `- ${l}`),
    "## 📍 社課地點", ...lines(v.place)].join("\n");
}
function aboutHTML(text) {
  const inline = t => esc(t)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+|[\w-]+\.html(?:#[\w-]+)?)\)/g, '<a href="$2" style="color:var(--caramel-dark);font-weight:700">$1</a>');
  let out = "", list = false;
  String(text || "").split("\n").map(l => l.trim()).forEach(l => {
    const item = l.match(/^[-•]\s*(.+)$/);
    if (!!item !== list) { out += item ? "<ul>" : "</ul>"; list = !!item; }
    if (!l) return;
    const h = l.match(/^(##?)\s*(.+)$/);
    out += item ? `<li>${inline(item[1])}</li>` : h ? (h[1] === "#" ? `<h1>${inline(h[2])}</h1>` : `<h3>${inline(h[2])}</h3>`) : `<p>${inline(l)}</p>`;
  });
  return `<div class="article-body about-text">${out}${list ? "</ul>" : ""}</div>`;
}

const PAGES = {
  home() {
    $("#home-news").innerHTML = db("news").slice().sort(byDateDesc).slice(0, 4).map(newsItem).join("");
    $("#home-gallery").innerHTML = db("albums").slice().sort(byDateDesc).slice(0, 4).map(albumCard).join("");
    // 首頁主畫面：已登入就改成前往 Profile
    const login = $("#hero-login");
    if (login && typeof currentUser === "function" && currentUser()) { login.href = "profile.html"; login.textContent = "我的 Profile →"; }
  },
  news() {
    const list = $("#news-list");
    const draw = t => list.innerHTML = db("news").filter(n => t === "all" || n.type === t).sort(byDateDesc).map(newsItem).join("") || `<li class="empty">目前沒有公告</li>`;
    filters("#news-filters", [["all", "全部"], ...Object.entries(NEWS_TYPE)], draw);
    draw("all");
  },
  "news-detail"() {
    const n = Store.get("news", getParam("id")) || db("news").slice().sort(byDateDesc)[0];
    if (!n) return;
    document.title = `${n.title}｜${SITE.fullName}`;
    $("#article").innerHTML = `<div class="article-head"><div class="meta"><span class="news-date">${esc(n.date)}</span><span class="badge ${esc(n.type)}">${NEWS_TYPE[n.type] || "公告"}</span></div><h1>${esc(n.title)}</h1></div>
      <div class="article-body">${paras(n.body)}</div>${Media.gallery(n.media)}`;
    bindMediaLightbox(n.media);
  },
  gallery() {
    const grid = $("#gallery-grid");
    grid.innerHTML = db("albums").slice().sort(byDateDesc).map(albumCard).join("") || `<p class="empty">還沒有相簿</p>`;
  },
  "gallery-detail"() {
    const a = getParam("id") ? Store.get("albums", getParam("id")) : db("albums").slice().sort(byDateDesc)[0];
    if (!a) { $("#article").textContent = "相簿不存在或目前無權查看。社員請先登入。"; return; }
    document.title = `${a.title}｜${SITE.fullName}`;
    $("#article").innerHTML = `<div class="article-head"><div class="meta"><span class="news-date">${esc(a.date)}</span><span class="card-meta">${a.photos.length} 張照片</span></div>
        <div class="head-row"><h1>${a.membersOnly ? "🔒 社員限定 · " : ""}${esc(a.title)}</h1>${/^https:\/\//i.test(a.link || "") ? `<a class="btn" href="${esc(a.link)}" target="_blank" rel="noopener">雲端相簿資料夾 →</a>` : ""}</div></div>
      ${a.photos.length ? `<div class="photo-grid">${a.photos.map((p, i) => `<figure data-i="${i}">${Media.frame(p, "photo")}${p.caption ? `<figcaption>${esc(p.caption)}</figcaption>` : ""}</figure>`).join("")}</div>`
        : `<div class="card-thumb ${esc(a.tone)}" style="border-radius:var(--radius);max-width:320px;margin:0 auto">${art(a.art)}</div><p class="empty">照片整理中，敬請期待！</p>`}`;
    const grid = $(".photo-grid");
    if (grid) grid.addEventListener("click", e => {
      const f = e.target.closest("figure");
      if (f && !e.target.closest("button,input")) openLightbox(a.photos, +f.dataset.i);
    });
  },
  recipe() { $("#recipe-grid").innerHTML = db("recipes").map(recipeCard).join(""); },
  "recipe-detail"() {
    const r = Store.get("recipes", getParam("id")) || db("recipes")[0];
    if (!r) return;
    document.title = `${r.title}｜${SITE.fullName}`;
    // 食譜只顯示名稱和 PDF
    $("#article").innerHTML = `<div class="article-head"><h1>${esc(r.title)}</h1></div>
      ${r.media && r.media.length ? Media.gallery(r.media) : `<p class="empty" style="padding:30px">食譜 PDF 整理中，敬請期待！</p>`}`;
    bindMediaLightbox(r.media);
  },
  blog() { $("#blog-grid").innerHTML = db("blog").slice().sort(byDateDesc).map(blogCard).join("") || `<p class="empty">還沒有日誌</p>`; },
  "blog-detail"() {
    const b = Store.get("blog", getParam("id")) || db("blog").slice().sort(byDateDesc)[0];
    if (!b) return;
    document.title = `${b.title}｜${SITE.fullName}`;
    $("#article").innerHTML = `<div class="article-head"><div class="meta"><span class="news-date">${esc(b.date)}</span><span class="card-meta">by ${esc(b.author)}</span></div><h1>${esc(b.title)}</h1></div>
      <div class="article-body">${paras(b.body)}</div>${Media.gallery(b.media)}`;
    bindMediaLightbox(b.media);
  },
  about() {
    $("#about").innerHTML = aboutHTML(aboutText(Store.setting("about")));
  },
  faq() {
    $("#faq-list").innerHTML = FAQ.map(f => `<details class="faq-item"><summary>${f.q}</summary><div class="a">${f.a}</div></details>`).join("");
  },
  grouping() {
    const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const input = $("#g-input"), out = $("#g-output");
    $("#g-sample").addEventListener("click", () => {
      input.value = ["場次\t學號\t姓名\t想同組的人",
        "12/1 (一)\tB111\t王小明\t陳小美", "12/1 (一)\tB112\t陳小美\t王小明", "12/1 (一)\tB113\t林大雄\t張靜香、B115",
        "12/1 (一)\tB114\t張靜香\t", "12/1 (一)\tB115\t黃胖虎\t李小夫", "12/1 (一)\tB116\t李小夫\t",
        "12/1 (一)\tB117\t吳阿華\t", "12/3 (三)\tB118\t鄭阿珍\t王小明", "12/3 (三)\tB119\t周出木\t鄭阿珍", "12/3 (三)\tB120\t蔡小花\t"].join("\n");
    });
    $("#g-run").addEventListener("click", () => {
      const rows = input.value.split(/\r?\n/).map(l => l.split(l.includes("\t") ? "\t" : ",")).filter(c => c.join("").trim());
      if (rows.length && /場次|學號|姓名/.test(rows[0].join(""))) rows.shift();
      if (!rows.length) { out.innerHTML = `<p class="empty">請先貼上報名名單</p>`; return; }
      const data = rows.map(c => ({ session: (c[0] || "").trim(), id: (c[1] || "").trim(), name: (c[2] || "").trim(), friends: c.slice(3).join("、") }));
      const size = +$("#g-size").value || 4;
      const result = Grouping.makeGroupsBySession(data, { groupSize: size });
      const tsv = ["場次\t組別\t學號\t姓名"];
      out.innerHTML = result.map(s => {
        s.groups.forEach((g, i) => g.forEach(p => tsv.push(sheetLine([s.session, `第 ${i + 1} 組`, p.id, p.name]))));
        return `<div class="article" style="max-width:none;margin-bottom:20px">
          <div class="article-head"><h1>${esc(s.session)}　<small style="font-size:1rem;color:var(--muted)">${s.groups.reduce((a, g) => a + g.length, 0)} 人・${s.groups.length} 組</small></h1></div>
          <div class="grid grid-4">${s.groups.map((g, i) => `<div class="recipe-note"><strong>第 ${i + 1} 組</strong>（${g.length} 人）<br>${g.map(p => esc(p.name)).join("<br>")}</div>`).join("")}</div>
          ${s.notes.length ? `<div class="notice-box" style="text-align:left;margin:20px 0 0;max-width:none"><strong>⚠️ 需要留意</strong><ul style="margin:8px 0 0 1.2em">${s.notes.map(n => `<li>${esc(n)}</li>`).join("")}</ul></div>` : ""}
        </div>`;
      }).join("") + `<div style="text-align:center"><button class="btn caramel" id="g-copy" type="button">複製分組結果（可貼回試算表）</button> <span id="g-copied" class="form-hint"></span></div>`;
      $("#g-copy").addEventListener("click", async () => {
        try { await navigator.clipboard.writeText(tsv.join("\n")); $("#g-copied").textContent = "已複製！"; }
        catch { $("#g-copied").textContent = "無法自動複製，請手動選取上方結果"; }
      });
    });
  },
};

function filters(sel, opts, onPick) {
  const wrap = $(sel);
  wrap.innerHTML = opts.map(([v, l], i) => `<button class="filter-btn ${i === 0 ? "active" : ""}" data-v="${v}">${l}</button>`).join("");
  wrap.addEventListener("click", e => {
    const b = e.target.closest(".filter-btn");
    if (!b) return;
    wrap.querySelectorAll(".filter-btn").forEach(x => x.classList.toggle("active", x === b));
    onPick(b.dataset.v);
  });
}

/* ---------- 啟動 ---------- */
document.addEventListener("DOMContentLoaded", async () => {
  document.querySelectorAll("[data-art]").forEach(el => { el.innerHTML = art(el.dataset.art); });
  // 正式版：先從資料庫讀資料（預覽版直接用瀏覽器裡的範例資料）
  if (typeof Backend !== "undefined" && Backend.live) {
    try { await Backend.init(); }
    catch (e) {
      console.error("網站初始化失敗");
      document.querySelector("main") && document.querySelector("main").insertAdjacentHTML("afterbegin",
        `<div class="container"><div class="notice-box" style="margin:30px auto">網站暫時連不上資料庫，請稍後重新整理。</div></div>`);
      renderHeader(); renderFooter();
      return;
    }
  }
  renderHeader();
  renderFooter();
  if (typeof Backend !== "undefined" && Backend.live && Backend.scope === "mfa" && document.body.dataset.page !== "profile") {
    const link = document.createElement("a");
    link.href = "profile.html";
    link.className = "notice-box";
    link.style.display = "block";
    link.textContent = "幹部請到個人頁面完成雙因素驗證，以使用管理工具。";
    document.querySelector("main")?.prepend(link);
  }
  if (typeof renderDemoBar === "function") renderDemoBar();
  const p = PAGES[document.body.dataset.page];
  if (p) p();
  // 正式版：先顯示的是上次看過的內容，最新資料讀完有變化就重畫
  if (typeof Backend !== "undefined" && Backend.live && Backend.refreshed) {
    Backend.refreshed.then(changed => { if (changed) { renderHeader(); if (p) p(); } }).catch(() => console.warn("更新資料失敗"));
  }
});
// CSV 和剪貼簿會由試算表推斷型別。只在輸出時處理文字，不改變原始資料。
function sheetText(value) {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  const text = String(value ?? "").replace(/[\t\r\n\u2028\u2029]/g, " ");
  return /^[\s\p{Cc}\p{Cf}]*[=+@\-＝＋＠－]/u.test(text) ? "'" + text : text;
}
function sheetLine(values) {
  return values.map(sheetText).join("\t");
}
