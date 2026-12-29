// 建置時共用網站資料與插圖，所有頁面首屏都有導覽列。
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const read = name => fs.readFileSync(path.join(__dirname, "..", "js", name + ".js"), "utf8");
const { SITE, art } = vm.runInNewContext(read("data") + "\n" + read("main") + "\n({SITE, art})", {
  window: { addEventListener() {} },
  document: { addEventListener() {} }
});
const NAV = [
  { href: "index.html", en: "HOME", zh: "首頁", key: "home" },
  { href: "news.html", en: "NEWS", zh: "最新公告", key: "news" },
  { href: "event.html", en: "EVENT", zh: "活動報名", key: "event" },
  { href: "gallery.html", en: "GALLERY", zh: "活動相簿", key: "gallery" },
  { href: "recipe.html", en: "RECIPE", zh: "食譜", key: "recipe" },
  { href: "membership.html", en: "MEMBERSHIP", zh: "成為社員", key: "membership" },
  { href: "about.html", en: "ABOUT", zh: "關於我們", key: "about" },
];

function header(page) {
  const logo = SITE.logo ? `<img src="${SITE.logo}" alt="${SITE.fullName}">` : art("whisk").replace("<svg", '<svg width="30" height="30"');
  return `
  <header class="site-header">
    <div class="header-bar"><div class="container header-top">
      <a href="index.html" class="logo" aria-label="回到首頁">
        <span class="logo-mark">${logo}</span>
        <span class="logo-text"><strong>${SITE.name}</strong><small>${SITE.fullName}</small></span>
      </a>
      <div class="account-links">
        <a href="login.html" class="btn-pill solid">Login</a>
        <button class="menu-toggle" aria-label="開啟選單" aria-expanded="false">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>
        </button>
      </div>
    </div></div>
    <nav class="main-nav"><div class="container"><ul>
      ${NAV.map(n => `<li><a href="${n.href}" class="${n.key === page.split("-")[0] ? "active" : ""}">${n.en}<span>${n.zh}</span></a></li>`).join("")}
    </ul></div></nav>
  </header>
  <svg class="drip" viewBox="0 0 1200 26" preserveAspectRatio="none" aria-hidden="true"><path fill="currentColor" d="M0 0h1200v8c-30 0-30 14-50 14s-18-14-46-14-24 10-52 10-30-10-60-10-26 18-50 18-26-18-56-18-30 8-60 8-28-8-58-8-24 16-48 16-26-16-56-16-30 10-58 10-26-10-54-10-28 14-52 14-24-14-56-14-30 9-60 9-26-9-54-9-26 17-50 17-26-17-58-17-28 10-56 10-28-10-58-10-24 12-48 12S48 8 24 8 0 12 0 12z"/></svg>`;

}
function footer() {
  return `
  <footer class="site-footer">
    <svg class="drip" viewBox="0 0 1200 26" preserveAspectRatio="none" aria-hidden="true"><path fill="currentColor" d="M0 0h1200v8c-30 0-30 14-50 14s-18-14-46-14-24 10-52 10-30-10-60-10-26 18-50 18-26-18-56-18-30 8-60 8-28-8-58-8-24 16-48 16-26-16-56-16-30 10-58 10-26-10-54-10-28 14-52 14-24-14-56-14-30 9-60 9-26-9-54-9-26 17-50 17-26-17-58-17-28 10-56 10-28-10-58-10-24 12-48 12S48 8 24 8 0 12 0 12z"/></svg>
    <div class="container footer-inner">
      <div class="footer-about">
        <a href="index.html" class="logo"><span class="logo-text"><strong>${SITE.name}</strong><small>${SITE.fullName}</small></span></a>
        <p>${SITE.enName}</p>
        <div class="social">
          <a href="${SITE.instagram}" target="_blank" rel="noopener" aria-label="Instagram"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor"/></svg></a>
          <a href="${SITE.email ? "mailto:" + SITE.email : SITE.instagram}" aria-label="Email" style="display:none"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/></svg></a>
        </div>
      </div>
      <div><h4>SUPPORT</h4><ul>
        <li><a href="faq.html">常見問題</a></li><li><a data-contact href="${SITE.email ? "mailto:" + SITE.email : SITE.instagram}">聯絡我們</a></li>
        <li><a href="faq.html#privacy">隱私權政策</a></li>
      </ul></div>
    </div>
    <div class="copyright">© ${new Date().getFullYear()} ${SITE.fullName} ${SITE.enName}. All rights reserved.</div>
  </footer>`;
}

const pages = process.argv.slice(2);
process.stdout.write(JSON.stringify({
  headers: Object.fromEntries(pages.map(page => [page, header(page)])),
  footer: footer(),
  cupcake: art("cupcake")
}));
