// 產生 sitemap.xml（網站地圖），給 Google 等搜尋引擎看
// 用法（在 repo 根目錄執行）：node scripts/build_sitemap.js
// 每次在 js/data.js 新增公告、食譜、日誌後執行一次，再推上 GitHub。

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const BASE_URL = "https://nsysuyumyum.github.io/yumyum-website/"; // 換網域時改這裡（和 build_pages.py 一致）
const root = path.join(__dirname, "..");

// 讀取 data.js 裡的資料
const ctx = {};
vm.createContext(ctx);
vm.runInContext(
  fs.readFileSync(path.join(root, "js/data.js"), "utf8") +
    "\n;this.NEWS = NEWS; this.RECIPES = RECIPES; this.BLOG = BLOG; this.CLASSES = CLASSES; this.ALBUMS = ALBUMS;",
  ctx
);

const today = new Date().toISOString().slice(0, 10);
const toISO = d => d.replace(/\./g, "-"); // 2026.11.20 → 2026-11-20

const urls = [
  { loc: "", priority: "1.0", changefreq: "weekly" },
  { loc: "news.html", priority: "0.8", changefreq: "weekly" },
  { loc: "event.html", priority: "0.8", changefreq: "weekly" },
  { loc: "gallery.html", priority: "0.7", changefreq: "monthly" },
  { loc: "recipe.html", priority: "0.7", changefreq: "monthly" },
  { loc: "membership.html", priority: "0.8", changefreq: "monthly" },
  { loc: "about.html", priority: "0.6", changefreq: "yearly" },
  { loc: "faq.html", priority: "0.5", changefreq: "yearly" },
  ...ctx.NEWS.map(n => ({ loc: `news-detail.html?id=${n.id}`, lastmod: toISO(n.date), priority: "0.5" })),
  ...ctx.CLASSES.map(c => ({ loc: `event-detail.html?id=${c.id}`, priority: "0.6" })),
  ...ctx.ALBUMS.map(a => ({ loc: `gallery-detail.html?id=${a.id}`, priority: "0.5" })),
  ...ctx.RECIPES.map(r => ({ loc: `recipe-detail.html?id=${r.id}`, priority: "0.5" })),
];

const esc = s => s.replace(/&/g, "&amp;");
const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    u => `  <url>
    <loc>${esc(BASE_URL + u.loc)}</loc>
    <lastmod>${u.lastmod || today}</lastmod>${u.changefreq ? `\n    <changefreq>${u.changefreq}</changefreq>` : ""}
    <priority>${u.priority}</priority>
  </url>`
  )
  .join("\n")}
</urlset>
`;

fs.writeFileSync(path.join(root, "sitemap.xml"), xml);
console.log(`sitemap.xml：${urls.length} 個網址`);
