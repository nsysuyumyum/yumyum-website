/* =========================================================
   共用：頁首、頁尾、插圖、各頁面內容渲染
   ========================================================= */

const NEWS_TYPE = { notice: "公告", class: "社課", event: "活動" };
const newsCategory = n => Object.hasOwn(NEWS_TYPE, n.type) ? n.type : "notice";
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
// 只接受固定的站內目的地。OAuth 回來時沿用同一分頁的紀錄。
function loginLink() {
  const page = document.body.dataset.page;
  const target = page === "membership" ? "membership.html"
    : page === "event-detail" && getParam("id") ? "event-detail.html?id=" + encodeURIComponent(getParam("id")) : "";
  return target ? "login.html?next=" + encodeURIComponent(target) : "login.html";
}
function loginTarget(value) {
  if (value === "membership.html") return value;
  if (typeof value === "string" && value.startsWith("event-detail.html?id=")) {
    const id = new URLSearchParams(value.split("?")[1]).get("id");
    if (id) return "event-detail.html?id=" + encodeURIComponent(id);
  }
  return "profile.html";
}
function accountLinks() {
  const u = typeof currentUser === "function" ? currentUser() : null;
  if (!u) return `<a href="${loginLink()}" class="btn-pill solid">登入</a>`;
  const role = { staff: "幹部", member: "學期社員", single: "單堂社員", general: "非社員" }[u.role] || "";
  return `<a href="profile.html" class="btn-pill solid user-pill">我的帳戶<span>${role}</span></a>`;
}

function updateAccount() {
  const link = document.querySelector("#site-header .account-links > a");
  if (link) link.outerHTML = accountLinks();
}

/* ---------- 共用元件 ---------- */
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const paras = body => `<p class="long-text">${esc(Array.isArray(body) ? body.join("\n") : body || "")}</p>`;
const byDateDesc = (a, b) => String(b.date).localeCompare(String(a.date));
const db = t => (typeof Store !== "undefined" ? Store.all(t) : []);

function newsItem(n) {
  return `<li class="news-item"><a href="news-detail.html?id=${esc(n.id)}">
    <span class="news-date">${esc(n.date)}</span>
    <span class="badge ${newsCategory(n)}">${NEWS_TYPE[newsCategory(n)]}</span>
    <span class="news-title">${esc(n.title)}</span>
    <span class="news-arrow">→</span></a></li>`;
}

function albumVisible(a) {
  if (!a) return false;
  if (!a.membersOnly) return true;
  const user = currentUser();
  if (!user) return false;
  if (Store.live) return true; // 正式版由資料庫逐筆檢查，無須下載活動名單。
  return user.role === "staff" || (!!a.classId && Store.all("registrations").some(r =>
    r.classId === a.classId && r.userId === user.id && r.status === "confirmed"));
}

const albumReady = a => (a.photoCount ?? a.photos?.length ?? 0) > 0 || /^https:\/\//i.test(a.link || "");
function collection(items, ready, card, label, empty) {
  const published = items.filter(ready), pending = items.filter(item => !ready(item));
  const intro = published.length ? "" : `<div class="empty collection-note">
    <div aria-hidden="true" class="collection-art">${art(label === "照片" ? "cupcake" : "whisk")}</div>
    <p>${pending.length ? siteCopy("home", label === "照片" ? "photos" : "recipe") : siteCopy("home",empty)}</p>
    <div class="empty-links"><a class="view-more" href="event.html">瀏覽社課與活動 →</a>
      <a class="view-more" href="news.html">查看最新公告 →</a></div></div>`;
  return intro + published.map(card).join("") + (pending.length ? `<details class="collection-note">
    <summary>${label}整理中（${pending.length}）</summary>
    <div class="grid grid-4">${pending.map(card).join("")}</div></details>` : "");
}
function albumCard(a) {
  return `<a class="card" href="gallery-detail.html?id=${esc(a.id)}">
    <div class="card-cover">${coverHTML(a)}${(n => n ? `<span class="photo-count">${n} 張</span>` : a.link ? "雲端相簿" : `<span class="photo-count">${siteCopy("home","photoTag")}</span>`)(a.photoCount ?? (a.photos || []).length)}</div>
    <div class="card-body">
      <div class="card-meta"><span>${esc(a.date)}</span>${a.membersOnly ? " 🔒 活動限定" : ""}</div>
      <h3 class="card-title">${esc(a.title)}</h3>
    </div></a>`;
}

function recipeCard(r) {
  return `<a class="card" href="recipe-detail.html?id=${esc(r.id)}">
    <div class="card-cover">${coverHTML(r, "recipe")}</div>
    <div class="card-body"><h3 class="card-title">${esc(r.title)}</h3>${r.media?.length ? "" : `<span class="card-meta">${siteCopy("home","recipeTag")}</span>`}</div></a>`;
}

function blogCard(b) {
  const body = Array.isArray(b.body) ? b.body[0] : String(b.body || "").split("\n")[0];
  return `<a class="card" href="blog-detail.html?id=${esc(b.id)}">
    <div class="card-cover">${coverHTML(b)}</div>
    <div class="card-body">
      <div class="card-meta"><span>${esc(b.date)}</span><span>by ${esc(b.author)}</span></div>
      <h3 class="card-title">${esc(b.title)}</h3>
      <p class="card-text">${esc(plainArticle(body))}</p>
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
// 網站長文共用格式。只產生指定的標籤，使用者輸入的 HTML 仍顯示為文字。
function articleHTML(value) {
  const text = (Array.isArray(value) ? value.join("\n") : String(value ?? "")).replace(/\r\n?/g,"\n");
  if (!text) return "";
  const rich = renderRich(text, false);
  if (rich !== null) return `<div class="article-body about-text rich-view">${rich}</div>`;
  if (!/^(?:#{1,2}\s|-\s|•)|\*\*|\]\(/m.test(text)) {
    return `<div class="article-body about-text">${paras(text)}</div>`;
  }
  const bold = part => esc(part).replace(/\*\*(.+?)\*\*/g,"<strong>$1</strong>");
  function inline(line) {
    let html = "", last = 0;
    const links = /\[([^\]\n]+)\]\((https?:\/\/[^\s<>"'()]+|[\w-]+\.html(?:[?#][^\s<>"'()]*)?)\)/gi;
    for (const m of line.matchAll(links)) {
      html += bold(line.slice(last,m.index));
      html += `<a href="${esc(m[2])}" rel="noopener noreferrer">${bold(m[1])}</a>`;
      last=m.index+m[0].length;
    }
    return html+bold(line.slice(last));
  }
  let html="", inList=false;
  for (const line of text.split("\n")) {
    const item=line.match(/^(?:-\s+|•\s*)(.+)$/);
    if (Boolean(item)!==inList) {
      html+=item ? "<ul>" : "</ul>";
      inList=Boolean(item);
    }
    if (item) { html+=`<li>${inline(item[1])}</li>`; continue; }
    if (!line.trim()) { html+="<br>"; continue; }
    const heading=line.match(/^(##?)\s+(.+)$/);
    const tag=heading ? (heading[1]==="#" ? "h2" : "h3") : "p";
    html+=`<${tag}>${inline(heading ? heading[2] : line)}</${tag}>`;
  }
  return `<div class="article-body about-text">${html}${inList ? "</ul>" : ""}</div>`;
}
function plainArticle(value) {
  const rich = renderRich(String(value || ""), true);
  if (rich !== null) return rich;
  return String(value || "").replace(/^#{1,2}\s+/gm,"").replace(/\*\*(.+?)\*\*/g,"$1")
    .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+|[\w-]+\.html(?:[?#][^\s)]*)?)\)/gi,"$1 ($2)");
}
// 儲存文字和格式，不直接使用貼上或資料庫提供的 HTML。
function richURL(value) {
  return typeof value==="string" && /^(?:https?:\/\/[^\s<>"']+|[\w-]+\.html(?:[?#][^\s<>"']*)?)$/i.test(value);
}
function renderRich(value, plain, base="") {
  if (!value.startsWith("YY1:[")) return null;
  const escape = s => plain ? s : s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
  function node(n, depth) {
    if (typeof n === "string") return escape(n);
    if (!Array.isArray(n) || depth>48) throw new Error();
    const [tag,attr,children] = n;
    if (tag==="img") {
      const [src,alt]=Array.isArray(attr)?attr:[];
      if(typeof src!=="string" || typeof alt!=="string") return "";
      const web=/^https:\/\/[^\s<>"']+$/i.test(src);
      if (!web && !/^data:image\/(?:webp|png|jpeg);base64,[a-zA-Z0-9+/=]+$/.test(src)) return "";
      return plain ? (alt||"圖片")+(web?" ("+src+")":"") : '<img referrerpolicy="no-referrer" src="'+escape(src)+'" alt="'+escape(alt)+'" style="max-width:100%;height:auto">';
    }
    if (tag==="br") return plain ? "\n" : "<br>";
    if (!["p","div","h2","h3","b","strong","i","em","u","ol","ul","li","a","span","font","s","strike","blockquote"].includes(tag)) throw new Error();
    const body = children.map(child=>node(child,depth+1)).join("");
    if (tag==="a" && richURL(attr)) {
      const url = /^https?:/i.test(attr) ? attr : base+attr;
      return plain ? body+" ("+url+")" : '<a href="'+escape(url)+'" rel="noopener noreferrer">'+body+'</a>';
    }
    if (plain) return (tag==="li"?"• ":"")+body+(/^(div|p|h2|h3|li|blockquote)$/.test(tag)?"\n":"");
    const styles=[];
    if (Array.isArray(attr)) {
      const [face,size,color,align,bold,italic,underline,background,leading]=attr;
      if (typeof background==="string" && /^#[0-9a-f]{6}$/i.test(background)) styles.push("background-color:"+background);
      if (["1","1.25","1.5","1.75","2","2.5"].includes(leading)) styles.push("line-height:"+leading);
      if (["Arial","Georgia","Verdana","Courier New","LXGW WenKai TC","Noto Sans TC"].includes(face)) styles.push("font-family:'"+face+"'");
      if ([1,2,3,4,5,6,7].includes(size)) styles.push("font-size:"+[0,10,13,16,18,24,32,48][size]+"px");
      if (typeof color==="string" && /^#[0-9a-f]{6}$/i.test(color)) styles.push("color:"+color);
      if (["left","right","center","justify"].includes(align)) styles.push("text-align:"+align);
      if (bold) styles.push("font-weight:700");
      if (italic) styles.push("font-style:italic");
      if (underline) styles.push("text-decoration:underline");
    }
    const name = tag==="font" || tag==="a" ? "span" : tag;
    return "<"+name+(styles.length?' style="'+styles.join(";")+'"':"")+">"+body+"</"+name+">";
  }
  try {
    const out=JSON.parse(value.slice(4)).map(n=>node(n,0)).join("");
    return plain ? out.trimEnd() : out;
  } catch { return null; }
}

function serializeEditor(editor) {
  function encode(el) {
    if (el.nodeType===3) return el.data;
    if (el.nodeType!==1) return "";
    const name=el.localName;
    if (name==="br") return ["br"];
    if (name==="img") return ["img",[el.getAttribute("src"),el.alt]];
    const children=Array.from(el.childNodes,encode);
    const style=el.style;
    const face=(el.getAttribute("face") || style.fontFamily).replace(/["']/g,"");
    const size=Number(el.getAttribute("size")) || [0,10,13,16,18,24,32,48].indexOf(parseInt(style.fontSize));
    const raw=el.getAttribute("color") || style.color;
    const hex=raw=>raw.startsWith("rgb(") ? "#"+raw.match(/\d+/g).map(v=>Number(v).toString(16).padStart(2,"0")).join("") : raw;
    const attr=[face,size>0?size:0,hex(raw),style.textAlign||el.getAttribute("align"),+(style.fontWeight==="bold"||Number(style.fontWeight)>=600),+(style.fontStyle==="italic"),+style.textDecoration.includes("underline"),hex(style.backgroundColor),style.lineHeight];
    if (name==="a") return ["a",el.getAttribute("href"),attr.some(Boolean)?[["span",attr,children]]:children];
    const tag=/^(p|div|h2|h3|b|strong|i|em|u|ol|ul|li|span|font|s|strike|blockquote)$/.test(name)?name:"span";
    if (tag==="span"&&!attr.some(Boolean)&&children.length===1) return children[0];
    return [tag,attr.some(Boolean)?attr:null,children];
  }
  if (!editor.textContent.trim() && !editor.querySelector("img")) return "";
  const text=editor.innerText;
  if (!editor.querySelector("img,b,strong,i,em,u,a,font,ul,ol,h2,h3,blockquote,s,strike,[style],[align]") &&
      !/^(?:#{1,2}\s|-\s|•|YY1:)|\*\*|\]\(/m.test(text)) return text;
  return "YY1:"+JSON.stringify(Array.from(editor.childNodes,encode));
}

// 僅保存這個帳號的編輯內容，不寫入金流欄位或登入資訊。
function localDraft(host, scope, capture, restore) {
  host._draft?.detach();
  if (!currentUserId()) return;
  const prefix="ym-draft-v1:"+currentUserId()+":";
  const key=prefix+JSON.stringify(scope);
  const note=document.createElement("div");
  note.className="draft-note";
  note.setAttribute("role","status");
  host.prepend(note);
  let prior, restoring=false;
  try {
    for(const id of Object.keys(localStorage).filter(k=>k.startsWith(prefix))){
      try {
        const stored=JSON.parse(localStorage.getItem(id));
        if(!stored?.at || Date.now()-stored.at>7*86400000) localStorage.removeItem(id);
        else if(id===key) prior=stored;
      } catch {}
    }
  } catch { note.textContent="此瀏覽器無法保存草稿"; }
  const clear=()=>{
    try {localStorage.removeItem(key);} catch {}
    prior=null; note.replaceChildren();
  };
  const save=()=>{
    if(restoring) return;
    try {
      const content=capture();
      localStorage.setItem(key,JSON.stringify({at:Date.now(),content}));
      note.textContent="草稿已存於此瀏覽器 · 保留 7 天";
      const discard=document.createElement("button");
      discard.type="button"; discard.textContent="刪除草稿";
      discard.onclick=clear; note.append(discard);
    } catch { note.textContent="草稿未儲存，請檢查瀏覽器儲存空間"; }
  };
  if(prior) {
    note.innerHTML='<span></span><button type="button">還原草稿</button><button type="button">捨棄草稿</button>';
    note.firstChild.textContent="有未送出的草稿 · "+new Date(prior.at).toLocaleString("zh-TW");
    note.lastChild.onclick=clear;
    note.querySelector("button").onclick=()=>{
      restoring=true;
      try {restore(prior.content);} finally {restoring=false;}
      if(note.isConnected) save();
    };
  }
  const onInput=e=>{
    if(e.target.matches("textarea,input:not([type=file])")) save();
  };
  host.addEventListener("input",onInput);
  const detach=()=>{host.removeEventListener("input",onInput);note.remove();delete host._draft;};
  return host._draft={clear,detach,save};
}
function formDraft(form, scope) {
  const list=[...form.querySelectorAll("textarea[name],input[name=title],input[name=author],input[name=semester]")];
  if(!list.some(x=>x.tagName==="TEXTAREA")) return;
  return localDraft(form,scope,()=>Object.fromEntries(list.map(x=>[x.name,x.value])),data=>{
    for(const el of list) if(typeof data[el.name]==="string") {
      el.value=data[el.name]; el.redrawRich?.();
      el.dispatchEvent(new Event("input",{bubbles:true}));
    }
  });
}
function addRichEditor(field) {
  const label=field.closest("label") || field.labels?.[0] || field.previousElementSibling;
  const caption=label?.firstChild?.textContent?.trim() || field.getAttribute("aria-label") || "內文";
  const wrap=document.createElement("div");
  wrap.className="rich-box";
  const bar=document.createElement("div");
  bar.className="rich-tools";
  bar.setAttribute("role","group");
  bar.setAttribute("aria-label","文字格式");
  const editor=document.createElement("div");
  editor.className="article-body about-text rich-view rich-edit";
  editor.contentEditable="true";
  editor.setAttribute("role","textbox");
  editor.setAttribute("aria-label",caption);
  editor.setAttribute("aria-multiline","true");
  editor.setAttribute("aria-required",String(field.required));
  editor.dataset.placeholder="在這裡輸入文字…";
  editor.style.minHeight=Math.min(340,Math.max(104,field.rows*26))+"px";
  const initial=document.createElement("div");
  field.redrawRich=()=>{
    initial.innerHTML=articleHTML(field.value);
    editor.replaceChildren(...(initial.firstElementChild?.childNodes || []));
  };
  field.redrawRich();
  (field.closest("label") || field).after(wrap);
  wrap.append(bar,editor);
  field.classList.add("rich-source");
  if (label?.tagName==="LABEL") label.addEventListener("click",e=>{
    if (e.target===label) { e.preventDefault(); editor.focus(); }
  });
  field.tabIndex=-1;
  field.setAttribute("aria-hidden","true");
  field.addEventListener("invalid",e=>{
    e.preventDefault();
    editor.focus();
    toast(field.validationMessage);
  });
  let saved;
  bar.addEventListener("mousedown",()=>remember(),true);
  function remember() {
    const sel=window.getSelection();
    if (sel.rangeCount && editor.contains(sel.getRangeAt(0).commonAncestorContainer)) saved=sel.getRangeAt(0).cloneRange();
    for (const btn of bar.querySelectorAll("[aria-pressed]")) btn.setAttribute("aria-pressed",String(document.queryCommandState(btn.dataset.cmd)));
  }
  function sync() {
    field.value=serializeEditor(editor);
    field.setCustomValidity(field.maxLength>0 && field.value.length>field.maxLength ? "內容含排版過長，請縮短文字或減少格式。" : "");
    field.dispatchEvent(new Event("input",{bubbles:true}));
    remember();
  }
  for (const type of ["keyup","mouseup","touchend","focusout","focus"]) editor.addEventListener(type,remember);
  editor.addEventListener("input",sync);
  editor.addEventListener("paste",e=>{
    e.preventDefault();
    document.execCommand("insertText",false,e.clipboardData.getData("text/plain"));
  });
  editor.addEventListener("drop",e=>e.preventDefault());
  async function run(cmd,value) {
    if (field.disabled) return;
    const range=saved;
    editor.focus();
    if (range && editor.contains(range.commonAncestorContainer)) {
      const sel=window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    }
    if (cmd==="image") {
      const selection=window.getSelection();
      if (!selection.rangeCount) return;
      const at=selection.getRangeAt(0).cloneRange();
      const image=await richImageDialog(currentUser()?.role==="staff");
      if (!image || !editor.isConnected || !editor.contains(at.commonAncestorContainer) || field.disabled) return;
      editor.focus();
      selection.removeAllRanges(); selection.addRange(at);
      cmd="insertHTML"; value=image.outerHTML;
    }
    if (cmd==="leading") {
      const sel=window.getSelection();
      if(!sel.rangeCount) return;
      const blocks=()=>[...editor.querySelectorAll("p,div,li,h2,h3,blockquote")].filter(el=>sel.getRangeAt(0).intersectsNode(el));
      if(!blocks().length) document.execCommand("formatBlock",false,"div");
      for(const block of blocks()) block.style.lineHeight=value;
      sync(); return;
    }
    if (cmd==="link") {
      const selection=window.getSelection();
      if (!selection.rangeCount) return;
      const anchor=selection.anchorNode?.parentElement?.closest("a");
      const linkRange=selection.getRangeAt(0).cloneRange();
      const url=await richLinkDialog(anchor?.getAttribute("href"));
      if (!editor.isConnected || !editor.contains(linkRange.commonAncestorContainer)) return;
      editor.focus();
      selection.removeAllRanges();
      selection.addRange(linkRange);
      if (!url || field.disabled) return;
      if (selection.isCollapsed && !anchor) {
        const link=document.createElement("a");
        link.href=url;
        link.textContent=url;
        cmd="insertHTML"; value=link.outerHTML;
      } else {
        if (selection.isCollapsed) selection.selectAllChildren(anchor);
        cmd="createLink"; value=url;
      }
    }
    if (cmd==="clear") {
      document.execCommand("unlink",false);
      document.execCommand("formatBlock",false,"div");
      cmd="removeFormat";
    }
    if(cmd==="hiliteColor") document.execCommand("styleWithCSS",false,true);
    document.execCommand(cmd,false,value);
    if(cmd==="hiliteColor") document.execCommand("styleWithCSS",false,false);
    if (field.value!==serializeEditor(editor)) sync();
    else remember();
  }
  function button(cmd,label,icon,toggle=false) {
    const btn=document.createElement("button");
    btn.type="button";
    btn.dataset.cmd=cmd;
    btn.title=label;
    btn.setAttribute("aria-label",label);
    if (toggle) btn.setAttribute("aria-pressed","false");
    const path={
      undo:"M9 5 3 11l6 6M4 11h10a6 6 0 0 1 6 6",
      redo:"m15 5 6 6-6 6m5-6H10a6 6 0 0 0-6 6",
      link:"m10 13 4-4m-3-2 2-2a4.25 4.25 0 0 1 6 6l-3 3m-3 3-2 2a4.25 4.25 0 0 1-6-6l3-3",
      unlink:"m11 7 2-2a4.25 4.25 0 0 1 6 6l-1 1m-5 5-2 2a4.25 4.25 0 0 1-6-6l2-2M3 3l18 18",
      insertUnorderedList:"M9 5h12M9 12h12M9 19h12M3 5h1M3 12h1M3 19h1",
      insertOrderedList:"M10 6h11M10 12h11M10 18h11M3 5l2-1v5M3 14q1-2 3-1t-1 4l-2 2h4"
    }[cmd];
    if (path) btn.innerHTML=`<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${path}"/></svg>`;
    else btn.textContent=icon;
    btn.onmousedown=e=>e.preventDefault();
    btn.onclick=()=>run(cmd);
    bar.append(btn);
  }
  function menu(cmd,label,options) {
    const select=document.createElement("select");
    select.title=label;
    select.setAttribute("aria-label",label);
    select.add(new Option(label,""));
    for (const [val,text] of options) {
      const opt=new Option(text,val);
      if(cmd==="foreColor") opt.style.color=val;
      if(cmd==="hiliteColor") opt.style.backgroundColor=val;
      if(cmd==="fontName") opt.style.fontFamily=val;
      select.add(opt);
    }
    select.onchange=()=>{
      const value=select.value;
      select.selectedIndex=0;
      if (value) cmd==="align"?run(value):run(cmd,value);
    };
    bar.append(select);
  }
  button("undo","復原","↶");
  button("redo","重做","↷");
  menu("fontName","字型",[["Noto Sans TC","黑體"],["LXGW WenKai TC","楷體"],["Arial","Arial"],["Georgia","Georgia"],["Courier New","等寬字"]]);
  menu("formatBlock","段落",[["div","內文"],["h2","大標題"],["h3","小標題"]]);
  menu("fontSize","大小",[[2,"小"],[3,"一般"],[4,"大"],[5,"特大"],[6,"超大"]]);
  button("bold","粗體","B",true);
  button("italic","斜體","I",true);
  button("underline","底線","U",true);
  menu("foreColor","字色",[["#3b2a24","巧克力棕"],["#89512d","焦糖棕"],["#ad7200","蜂蜜黃"],["#526629","開心果綠"],["#a83d49","莓果紅"],["#325f91","藍色"],["#222222","黑色"]]);
  menu("hiliteColor","底色",[["#fff0a6","檸檬黃"],["#dfe6b8","開心果綠"],["#ffd6db","莓果粉"],["#cfe5ff","天空藍"],["#efe2cf","奶茶色"],["transparent","無底色"]]);
  menu("leading","行距",["1","1.25","1.5","1.75","2","2.5"].map(x=>[x,x+" 倍"]));
  button("image","插入圖片","圖片");
  menu("align","對齊",[["justifyLeft","靠左"],["justifyCenter","置中"],["justifyRight","靠右"],["justifyFull","左右對齊"]]);
  button("insertUnorderedList","項目清單","• ☰",true);
  button("insertOrderedList","編號清單","1 ☰",true);
  button("link","插入連結","🔗");
  button("unlink","取消連結","取消連結");
  button("clear","清除格式","Tₓ");
}

function richImageDialog(staff) {
  return new Promise(resolve=>{
    const dialog=document.createElement("dialog");
    dialog.className="rich-link";
    dialog.setAttribute("aria-label","插入圖片");
    dialog.innerHTML=`<form><h3>插入圖片</h3><label>圖片網址<input type="url" placeholder="https://"></label>
      ${staff?'<label>或選擇圖片<input type="file" accept="image/jpeg,image/png,image/webp"></label><p class="form-hint">'+(Store.live?'插入時會立即上傳至公開圖庫，請勿上傳個人資料。':'本機圖片只保存在此瀏覽器。')+'</p>':""}
      <label>圖片說明<input type="text" maxlength="120" placeholder="簡短描述圖片內容"></label>
      <p role="status"></p><div class="modal-actions"><button type="button" class="btn-sm">取消</button><button class="btn-sm dark">插入</button></div></form>`;
    const file=dialog.querySelector("[type=file]"), url=dialog.querySelector("[type=url]"), status=dialog.querySelector("[role=status]");
    const submit=dialog.querySelector(".dark");
    let result=null;
    dialog.querySelector("button").onclick=()=>dialog.close();
    dialog.querySelector("form").onsubmit=async e=>{
      e.preventDefault();
      if(submit.disabled) return;
      let src=url.value.trim();
      const f=file?.files[0];
      if(f && src) {status.textContent="請選擇檔案或網址其中一種。";return;}
      if(f){
        if(!/^image\/(jpeg|png|webp)$/.test(f.type) || f.size>12*1024*1024) {status.textContent="請選擇 12 MB 內的 JPG、PNG 或 WebP 圖片。";return;}
        submit.disabled=true;
        status.textContent="圖片處理中…";
        try{
          const {items}=await Media.fromFiles([f]);
          if(!dialog.open) return;
          src=Store.live ? await Backend.uploadInline(items[0].src) : items[0].src;
        } catch {status.textContent="圖片處理失敗，請改用其他圖片或網址。";return;}
        finally {submit.disabled=false;}
      } else if(!/^https:\/\/[^\s<>"']+$/i.test(src)) {status.textContent="請提供 HTTPS 圖片網址。";return;}
      if(!dialog.open) return;
      result=document.createElement("img");
      result.referrerPolicy="no-referrer"; result.src=src;
      result.alt=dialog.querySelector("[type=text]").value.trim() || "圖片";
      dialog.close();
    };
    dialog.onclose=()=>{dialog.remove();resolve(result);};
    document.body.append(dialog);dialog.showModal();
  });
}
function richLinkDialog(current) {
  return new Promise(resolve=>{
    const dialog=document.createElement("dialog");
    dialog.className="rich-link";
    dialog.setAttribute("aria-label","插入連結");
    dialog.innerHTML='<form><label>連結網址<input type="text" inputmode="url" placeholder="https://" required></label><div class="modal-actions"><button type="button" class="btn-sm">取消</button><button class="btn-sm dark">套用</button></div></form>';
    const input=dialog.querySelector("input");
    input.value=current || "";
    input.oninput=()=>input.setCustomValidity("");
    dialog.querySelector("button").onclick=()=>dialog.close();
    dialog.querySelector("form").onsubmit=e=>{
      e.preventDefault();
      const value=input.value.trim();
      if (richURL(value)) dialog.close(value);
      else { input.setCustomValidity("請輸入完整的 http 或 https 網址。"); input.reportValidity(); }
    };
    dialog.onclose=()=>{ const url=dialog.returnValue; dialog.remove(); resolve(url); };
    document.body.append(dialog);
    dialog.showModal();
    input.focus();
  });
}

const PAGES = {
  home() {
    $("#home-news").innerHTML = db("news").slice().sort(byDateDesc).slice(0, 4).map(newsItem).join("");
    const albums = db("albums").filter(albumVisible).filter(albumReady).sort(byDateDesc).slice(0, 4);
    $("#home-gallery").innerHTML = albums.map(albumCard).join("");
    $("#home-gallery").closest("section").hidden = !albums.length;
    const upcoming = upcomingClasses();
    $("#home-events").innerHTML = upcoming.slice(0, 2).map(classCard).join("") || emptyEvents();
    const user = currentUser();
    const held = user?.registrations.filter(r => r.status === "held" && findClass(r.classId))
      .sort((a,b) => holdExpiry(a) - holdExpiry(b))[0];
    const link = $("#hero-primary");
    link.href = held ? resumeLink(held.classId) : upcoming.length ? "event.html" : "news.html";
    link.textContent = held ? "繼續報名 →" : upcoming.length ? "查看近期活動 →" : "查看最新公告 →";
  },
  news() {
    const list = $("#news-list");
    const draw = t => list.innerHTML = db("news").filter(n => t === "all" || newsCategory(n) === t).sort(byDateDesc).map(newsItem).join("") || `<li class="empty">${siteCopy("home","noNews")}</li>`;
    filters("#news-filters", Object.entries(NEWS_TYPE), draw);
  },
  "news-detail"() {
    const n = Store.get("news", getParam("id"));
    if (!n) { $("#article").textContent = SiteContent.text("home","noNewsDetail"); return; }
    document.title = `${n.title}｜${SITE.fullName}`;
    $("#article").innerHTML = `<div class="article-head"><div class="meta"><span class="news-date">${esc(n.date)}</span><span class="badge ${newsCategory(n)}">${NEWS_TYPE[newsCategory(n)]}</span></div><h1>${esc(n.title)}</h1></div>
      ${articleHTML(n.body)}${Media.gallery(n.media)}`;
    bindMediaLightbox(n.media);
  },
  gallery() {
    const grid = $("#gallery-grid");
    grid.innerHTML = collection(db("albums").filter(albumVisible).sort(byDateDesc), albumReady, albumCard, "照片", "noAlbums");
  },
  "gallery-detail"() {
    const a = Store.get("albums", getParam("id"));
    if (!albumVisible(a)) { $("#article").textContent = SiteContent.text("home","noAlbumDetail"); return; }
    document.title = `${a.title}｜${SITE.fullName}`;
    $("#article").innerHTML = `<div class="article-head"><div class="meta"><span class="news-date">${esc(a.date)}</span><span class="card-meta">${a.photos.length} 張照片</span></div>
        <div class="head-row"><h1>${a.membersOnly ? "🔒 活動限定 · " : ""}${esc(a.title)}</h1>${/^https:\/\//i.test(a.link || "") ? `<a class="btn" href="${esc(a.link)}" target="_blank" rel="noopener">${siteCopy("home","cloud")}</a>` : ""}</div></div>
      ${a.photos.length ? `<div class="photo-grid">${a.photos.map((p, i) => `<figure data-i="${i}">${Media.frame(p, "photo")}${p.caption ? `<figcaption>${esc(p.caption)}</figcaption>` : ""}</figure>`).join("")}</div>`
        : `<div class="card-thumb ${esc(a.tone)}" style="border-radius:var(--radius);max-width:320px;margin:0 auto">${art(a.art)}</div><p class="empty">${siteCopy("home","photos")}</p>`}`;
    const grid = $(".photo-grid");
    if (grid) grid.addEventListener("click", e => {
      const f = e.target.closest("figure");
      if (f && !e.target.closest("button,input")) openLightbox(a.photos, +f.dataset.i);
    });
  },
  recipe() { $("#recipe-grid").innerHTML = collection(db("recipes"), r => r.media?.length, recipeCard, "食譜", "noRecipes"); },
  "recipe-detail"() {
    const r = Store.get("recipes", getParam("id"));
    if (!r) { $("#article").textContent = SiteContent.text("home","noRecipeDetail"); return; }
    document.title = `${r.title}｜${SITE.fullName}`;
    // 食譜只顯示名稱和 PDF
    $("#article").innerHTML = `<div class="article-head"><h1>${esc(r.title)}</h1></div>
      ${r.media && r.media.length ? Media.gallery(r.media) : `<p class="empty" style="padding:30px">${siteCopy("home","recipe")}</p>`}`;
    bindMediaLightbox(r.media);
  },
  blog() { $("#blog-grid").innerHTML = db("blog").slice().sort(byDateDesc).map(blogCard).join("") || `<p class="empty">還沒有日誌</p>`; },
  "blog-detail"() {
    const b = Store.get("blog", getParam("id"));
    if (!b) return;
    document.title = `${b.title}｜${SITE.fullName}`;
    $("#article").innerHTML = `<div class="article-head"><div class="meta"><span class="news-date">${esc(b.date)}</span><span class="card-meta">by ${esc(b.author)}</span></div><h1>${esc(b.title)}</h1></div>
      ${articleHTML(b.body)}${Media.gallery(b.media)}`;
    bindMediaLightbox(b.media);
  },
  about() {
    $("#about").innerHTML = articleHTML(aboutText(Store.setting("about")));
  },
  faq() {
    const jumpToPolicy = location.hash === "#privacy" && !$("#faq-list").childElementCount;
    $("#faq-list").innerHTML = SiteContent.faq().map(f => `<details class="faq-item"><summary>${esc(f.q)}</summary><div class="a">${articleHTML(f.a)}</div></details>`).join("");
    if (jumpToPolicy) $("#privacy").scrollIntoView({behavior:"instant"});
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
  const previous = wrap.querySelector(".active")?.dataset.v;
  const current = opts.some(([v]) => v === previous) ? previous : "all";
  wrap.innerHTML = opts.map(([v, l]) => `<button class="filter-btn${current === v ? " active" : ""}" aria-pressed="${current === v}" data-v="${v}">${l}</button>`).join("");
  wrap.onclick = e => {
    const b = e.target.closest(".filter-btn");
    if (!b) return;
    const selected = !b.classList.contains("active");
    wrap.querySelectorAll(".filter-btn").forEach(x => {
      x.classList.toggle("active", selected && x === b);
      x.setAttribute("aria-pressed", String(selected && x === b));
    });
    onPick(selected ? b.dataset.v : "all");
  };
  onPick(current);
}

const isStaff = (area = "operations") => { const u = typeof currentUser === "function" && currentUser(); return !!u && u.role === "staff" && (!Store.live || Backend.canManage(area)); };

// 用原生 dialog 管理鍵盤焦點，Esc 和取消都不執行操作。
function confirmAction(title, label, message, danger = false) {
  const dialog = document.createElement("dialog");
  dialog.className = "action-dialog" + (danger ? " is-danger" : "");
  dialog.setAttribute("aria-labelledby","action-title");
  dialog.setAttribute("aria-describedby","action-note");
  dialog.innerHTML = `<div class="action-head"><span aria-hidden="true">${danger ? "!" : "?"}</span><h2 id="action-title"></h2></div>
    <p id="action-note"></p>
    <form method="dialog"><button class="btn-sm" value="cancel" autofocus>取消</button>
      <button class="btn-sm dark" value="accept" data-accept></button></form>`;
  dialog.querySelector("h2").textContent = title;
  dialog.querySelector("p").textContent = message;
  dialog.querySelector("[data-accept]").textContent = label;
  document.body.append(dialog);
  return new Promise(resolve => {
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(dialog.returnValue === "accept");
    }, {once:true});
    dialog.showModal();
  });
}

function toast(msg) {
  let t = $(".toast");
  if (!t) { t = document.createElement("div"); t.className = "toast"; t.setAttribute("role", "status"); document.body.appendChild(t); }
  t.textContent = msg;
  t.dataset.tone = /失敗|錯誤|無法|不足|過期|不能|不可|沒辦法|已經有人|已額滿|已變更|請先|中斷|請勿|必須|請核對/.test(msg) ? "error"
    : /^(已|寄信模式已)|成功$|已下載$|分組完成|抽籤完成/.test(msg) ? "success" : "note";
  t.classList.add("show");
  clearTimeout(t._h);
  t._h = setTimeout(() => t.classList.remove("show"), Math.min(10000, Math.max(3600, String(msg).length*125)));
}
// 模組路徑由建置程式依頁面產生，只有通過權限檢查才下載。
let adminReady;
async function renderPage() {
  const { page, admin } = document.body.dataset;
  const area = ["event", "event-detail", "members", "membership"].includes(page) ? "operations" : "content";
  if (admin && isStaff(area)) {
    adminReady ??= Promise.all(admin.split(" ").map(src => new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.async = false;
      script.src = src;
      script.onload = resolve;
      script.onerror = reject;
      document.head.appendChild(script);
    })));
    try { await adminReady; }
    catch {
      document.querySelector("main").insertAdjacentHTML("afterbegin",
        '<p role="alert" class="notice-box">幹部工具載入失敗，請重新整理。</p>');
      return;
    }
  } else if (page === "members") {
    $("#members").innerHTML = '<div class="notice-box"><h3>這裡是幹部專用頁面</h3><p>只有具社務管理權限的幹部可以進入。</p></div>';
    return;
  }
  SiteContent.apply();
  updateAccount();
  await PAGES[page]?.();
}

/* ---------- 啟動 ---------- */
document.addEventListener("DOMContentLoaded", async () => {
  document.documentElement.classList.add("loading-data");
  // 正式版：先從資料庫讀資料（預覽版直接用瀏覽器裡的範例資料）
  if (typeof Backend !== "undefined" && Backend.live) {
    if (Backend.auth.user) {
      const account = document.querySelector("#site-header .account-links > a");
      account.href = "profile.html";
      account.textContent = "我的帳戶";
    }
    try { await Backend.init(); }
    catch (e) {
      console.error("網站初始化失敗");
      document.querySelector("main") && document.querySelector("main").insertAdjacentHTML("afterbegin",
        `<div class="container"><div class="notice-box" style="margin:30px auto">網站暫時連不上資料庫，請稍後重新整理。</div></div>`);
      document.documentElement.classList.remove("loading-data");
      return;
    }
  }
  document.documentElement.classList.remove("loading-data");
  renderDemoBar();
  await renderPage();
  if (Backend.live && Backend.refreshed) {
    Backend.refreshed.then(changed => changed && !document.querySelector('[data-dirty="1"]') && renderPage()).catch(() => console.warn("更新資料失敗"));
  }
});
// 沿用瀏覽器和各表單的檢核規則，一次指出第一個需要修正的欄位。
let pendingField, clearFieldHint;
document.addEventListener("invalid", e => {
  const field = e.target;
  if (!field.form || !field.matches("input:not([type=file]), select, textarea") || !field.getClientRects().length) return;
  e.preventDefault();
  if (pendingField) return;
  pendingField = field;
  // 同一輪表單驗證可能連續觸發多個 invalid 事件。
  setTimeout(() => {
    pendingField = null;
    clearFieldHint?.();
    if (!field.isConnected || field.validity.valid) return;
    const hint = document.createElement("span");
    hint.className = "field-hint";
    hint.id = "field-hint";
    hint.setAttribute("role","alert");
    const missing = {date:"請選擇日期", time:"請選擇時間", "datetime-local":"請選擇日期和時間",
      "select-one":"請選擇一個選項", radio:"請選擇一個選項", checkbox:"請勾選此項目"};
    hint.textContent = !field.validity.customError && field.validity.valueMissing
      ? missing[field.type] || "請填寫此欄位" : field.validationMessage;
    const described = field.getAttribute("aria-describedby");
    const invalid = field.getAttribute("aria-invalid");
    const anchor = field.closest(".transfer-time,.check-line,.session-pick") || field;
    anchor.after(hint);
    field.setAttribute("aria-invalid","true");
    field.setAttribute("aria-describedby", [described,hint.id].filter(Boolean).join(" "));
    clearFieldHint = () => {
      hint.remove();
      for (const [key,value] of [["aria-describedby",described],["aria-invalid",invalid]]) {
        if (value === null) field.removeAttribute(key);
        else field.setAttribute(key,value);
      }
      clearFieldHint = null;
    };
    field.focus({preventScroll:true});
    field.scrollIntoView({block:"center",behavior:"instant"});
  }, 0);
}, true);
document.addEventListener("input", e => {
  if (e.target.getAttribute("aria-invalid")==="true" || e.target.closest(".schedule-editor,.transfer-time,.session-list")) clearFieldHint?.();
}, true);
document.addEventListener("submit", () => clearFieldHint?.(), true);

// 僅保護尚未送出的欄位，表格內即時儲存的編輯不在此列。
document.addEventListener("input", e => {
  const target = e.target.closest(".modal form, #dec-member, #add-reserved, #apply-form, #fee-form, #done-form, #onboard-form");
  if (target) target.dataset.dirty = "1";
});
window.addEventListener("beforeunload", e => {
  if (!document.querySelector('[data-dirty="1"]')) return;
  e.preventDefault();
  e.returnValue = "";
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
