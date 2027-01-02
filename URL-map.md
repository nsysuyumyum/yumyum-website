# YUMYUM 網址修改表

原網站根網址 ‒ https://nsysuyumyum.github.io/yumyum-website/

新網站根網址 https://nsysuyumyum.github.io/

{id} 代表每筆資料的識別碼。新網址將在 GitHub Pages 主站部署後生效。

| 頁面 | 原網址 | 新網址 |
|---|---|---|
| 首頁 | `https://nsysuyumyum.github.io/yumyum-website/index.html` | `https://nsysuyumyum.github.io/home` |
| 最新公告 | `https://nsysuyumyum.github.io/yumyum-website/news.html` | `https://nsysuyumyum.github.io/news` |
| 公告內頁 | `https://nsysuyumyum.github.io/yumyum-website/news-detail.html?id={id}` | `https://nsysuyumyum.github.io/news-detail?id={id}` |
| 活動報名 | `https://nsysuyumyum.github.io/yumyum-website/event.html` | `https://nsysuyumyum.github.io/event` |
| 活動內頁 | `https://nsysuyumyum.github.io/yumyum-website/event-detail.html?id={id}` | `https://nsysuyumyum.github.io/event-detail?id={id}` |
| 活動相簿 | `https://nsysuyumyum.github.io/yumyum-website/gallery.html` | `https://nsysuyumyum.github.io/gallery` |
| 相簿內頁 | `https://nsysuyumyum.github.io/yumyum-website/gallery-detail.html?id={id}` | `https://nsysuyumyum.github.io/gallery-detail?id={id}` |
| 食譜 | `https://nsysuyumyum.github.io/yumyum-website/recipe.html` | `https://nsysuyumyum.github.io/recipe` |
| 食譜內頁 | `https://nsysuyumyum.github.io/yumyum-website/recipe-detail.html?id={id}` | `https://nsysuyumyum.github.io/recipe-detail?id={id}` |
| 成為社員 | `https://nsysuyumyum.github.io/yumyum-website/membership.html` | `https://nsysuyumyum.github.io/membership` |
| 關於我們 | `https://nsysuyumyum.github.io/yumyum-website/about.html` | `https://nsysuyumyum.github.io/about` |
| 常見問題 | `https://nsysuyumyum.github.io/yumyum-website/faq.html` | `https://nsysuyumyum.github.io/faq` |
| 登入 | `https://nsysuyumyum.github.io/yumyum-website/login.html` | `https://nsysuyumyum.github.io/login` |
| 個人資料 | `https://nsysuyumyum.github.io/yumyum-website/profile.html` | `https://nsysuyumyum.github.io/profile` |
| 社員管理 | `https://nsysuyumyum.github.io/yumyum-website/members.html` | `https://nsysuyumyum.github.io/members` |
| 社課分組工具 | `https://nsysuyumyum.github.io/yumyum-website/grouping.html` | `https://nsysuyumyum.github.io/grouping` |
| 網站內容管理 | `https://nsysuyumyum.github.io/yumyum-website/content.html` | `https://nsysuyumyum.github.io/content` |

首頁也可用 https://nsysuyumyum.github.io/ 開啟。

## 需保留的功能連結

- `https://nsysuyumyum.github.io/login?next={回跳路徑}`
- `https://nsysuyumyum.github.io/event-detail?id={id}#action-box`
- `https://nsysuyumyum.github.io/profile#my-classes`
- `https://nsysuyumyum.github.io/faq#privacy`
- `https://nsysuyumyum.github.io/content#bank`

## 本機 sitemap.xml 收錄的詳細頁

同類型只需修改一次上表。以下供核對，線上資料庫新增的內容可能未列入。

- https://nsysuyumyum.github.io/news-detail?id=6
- https://nsysuyumyum.github.io/news-detail?id=5
- https://nsysuyumyum.github.io/news-detail?id=4
- https://nsysuyumyum.github.io/news-detail?id=3
- https://nsysuyumyum.github.io/news-detail?id=2
- https://nsysuyumyum.github.io/news-detail?id=1
- https://nsysuyumyum.github.io/event-detail?id=gingerbread
- https://nsysuyumyum.github.io/event-detail?id=strawberry-roll
- https://nsysuyumyum.github.io/event-detail?id=xmas-party
- https://nsysuyumyum.github.io/event-detail?id=basque
- https://nsysuyumyum.github.io/event-detail?id=tiramisu
- https://nsysuyumyum.github.io/event-detail?id=egg-tart
- https://nsysuyumyum.github.io/event-detail?id=club-expo
- https://nsysuyumyum.github.io/gallery-detail?id=al-strawberry
- https://nsysuyumyum.github.io/gallery-detail?id=al-basque
- https://nsysuyumyum.github.io/gallery-detail?id=al-tiramisu
- https://nsysuyumyum.github.io/gallery-detail?id=al-eggtart
- https://nsysuyumyum.github.io/gallery-detail?id=al-expo

## 其他項目

- jiumaru.html 是本機未納入版本控制的頁面，尚未確認上線。
- 程式中仍提及 blog.html 與 blog-detail.html?id={id}，根目錄沒有這兩個檔案。
- 更換根網址時，一併檢查 scripts/build_pages.py、scripts/build_sitemap.js、robots.txt、sitemap.xml、js/mail-preview.js、supabase/ClubMail.gs 及各頁的網頁中繼資料。
