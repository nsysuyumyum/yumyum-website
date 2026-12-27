"""產生網站的 HTML 頁面。

用法（在 repo 根目錄執行）：
    python3 scripts/build_pages.py .
改完這個檔案後重新執行，再執行 node scripts/build_sitemap.js 更新網站地圖。
"""
import sys, pathlib, json, subprocess, hashlib

root = pathlib.Path(__file__).resolve().parents[1]

def asset(path):
    digest = hashlib.sha256((root / path).read_bytes()).hexdigest()[:12]
    return f"{path}?v={digest}"

out = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else ".")

# 正式網址（之後若換成自己的網域，改這裡）
BASE_URL = "https://nsysuyumyum.github.io/yumyum-website/"
# Google Search Console 驗證碼：選「HTML 標記」驗證方式，把 content="..." 裡的值貼在這裡
GOOGLE_VERIFICATION = ""

DEFAULT_DESC = "中山大學甜點研究社 YUMYUM 官方網站：社課資訊、活動報名、甜點作品與食譜。"
DESC = {
    "index": "中山大學甜點研究社（NSYSU Baking Club／YUMYUM）官方網站。每週甜點社課、社展活動、社課食譜與入社申請。",
    "news": "中山大學甜點研究社最新公告：社課通知、活動消息與社員公告。",
    "event": "中山大學甜點研究社社課與活動時間表，社員可線上報名。",
    "gallery": "中山大學甜點研究社活動相簿：社課、社展擺攤與各種活動的照片。",
    "recipe": "中山大學甜點研究社社課食譜：小松鼠餅乾、泡芙、提拉米蘇、檸檬塔。",
    "membership": "成為中山大學甜點研究社社員：學期社員、單堂社員、非社員的權益與學期社員申請。",
    "about": "認識中山大學甜點研究社：我們在做什麼、幹部介紹與社課地點。",
    "faq": "中山大學甜點研究社常見問題與隱私權政策。",
}
NOINDEX = {"login", "profile", "members"}  # 不需要被搜尋到的頁面
QUERY_PAGES = {"news-detail", "recipe-detail", "blog-detail", "event-detail", "gallery-detail"}  # 用 ?id= 顯示內容的頁面

ORG_JSONLD = json.dumps({
    "@context": "https://schema.org",
    "@type": "Organization",
    "name": "中山大學 甜點研究社",
    "alternateName": ["YUMYUM", "NSYSU Baking Club", "中山甜點社"],
    "url": BASE_URL,
    "sameAs": ["https://www.instagram.com/nsysu_yumyum/"],
    "parentOrganization": {"@type": "CollegeOrUniversity", "name": "國立中山大學"},
}, ensure_ascii=False)


def seo_tags(name, title):
    desc = DESC.get(name, DEFAULT_DESC)
    url = BASE_URL if name == "index" else f"{BASE_URL}{name}.html"
    tags = [f'<meta name="description" content="{desc}">']
    if name in NOINDEX:
        tags.append('<meta name="robots" content="noindex">')
    if name not in QUERY_PAGES:
        tags.append(f'<link rel="canonical" href="{url}">')
    tags += [
        '<meta property="og:type" content="website">',
        '<meta property="og:site_name" content="中山大學 甜點研究社 YUMYUM">',
        f'<meta property="og:title" content="{title}">',
        f'<meta property="og:description" content="{desc}">',
        f'<meta property="og:url" content="{url}">',
        '<meta property="og:locale" content="zh_TW">',
    ]
    if GOOGLE_VERIFICATION:
        tags.append(f'<meta name="google-site-verification" content="{GOOGLE_VERIFICATION}">')
    if name == "index":
        tags.append(f'<script type="application/ld+json">{ORG_JSONLD}</script>')
    return "\n".join(tags)


HEAD = """<!DOCTYPE html>
<html lang="zh-Hant-TW">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; base-uri 'none'; object-src 'none'; form-action 'self'; script-src 'self' 'sha384-52qrr4g2otI6DO3GY9aVkrMvpcIQmZsUFXzMF3SqV/x7cWDxfdXmNBaNj1lio1MV' 'sha384-vtjasyidUo0kW94K5MXDXntzOJpQgBKXmE7e2Ga4LG0skTTLeBi97eFAXsqewJjw'; script-src-attr 'none'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob: https:; connect-src 'self' data: blob: https://atmnhnndhzpeseapbkxc.supabase.co; worker-src 'self' blob:">
<meta name="referrer" content="no-referrer">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>{title}</title>
{seo}
<link rel="preconnect" href="https://atmnhnndhzpeseapbkxc.supabase.co" crossorigin>
{preload}
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link id="site-fonts" media="print" href="https://fonts.googleapis.com/css2?family=Fredoka:wght@400;500;600;700&family=LXGW+WenKai+TC&family=Noto+Sans+TC:wght@400;500;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="{style}">
{scripts}
</head>
<body data-page="{page}">
<div id="site-header">{header}</div>
<main>
"""

FOOT = """
</main>
<div id="site-footer">{footer}</div>
</body>
</html>
"""

def page_hero(en, zh, crumb):
    return f"""<section class="page-hero container">
  <h1 class="en">{en}</h1>
  <p class="zh">{zh}</p>
  <p class="breadcrumb"><a href="index.html">HOME</a> ／ {crumb}</p>
</section>"""

def detail(page, en, zh, back_href, back_label):
    return page_hero(en, zh, f'<a href="{back_href}">{en}</a>') + f"""
<section class="container">
  <article class="article" id="article"></article>
  <div class="article-back"><a class="btn outline" href="{back_href}">← 回到{back_label}</a></div>
</section>"""

SITE = "中山大學 甜點研究社 YUMYUM"

pages = {}

pages["index"] = ("中山大學 甜點研究社 YUMYUM｜NSYSU Baking Club", "home", """
<section class="hero">
  <div class="container hero-inner">
    <div class="hero-copy">
      <p>NSYSU BAKING CLUB</p>
      <h1>中山大學<br>甜點研究社</h1>
      <a href="login.html" class="btn" id="hero-login">用 Google 登入 →</a>
    </div>
    <img src="assets/cupcake.svg" width="500" height="360" alt="">
  </div>
</section>

<nav class="container shortcuts" aria-label="社團快捷連結">
  <a href="event.html">
    <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18m-13 5 3 3 5-5"/></svg>
    社課活動
  </a>
  <a href="membership.html">
    <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="4"/><path d="M2 20a7 7 0 0 1 14 0m3-12v6m-3-3h6"/></svg>
    成為社員
  </a>
  <a href="recipe.html">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14M5 9l4 .5M5 13l4 .5M15 9.5l4-.5m-4 4.5 4-.5"/></svg>
    社課食譜
  </a>
  <a href="gallery.html">
    <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="9" r="1.6"/><path d="m4 18 5-5 3 3 4-5 5 5"/></svg>
    活動相簿
  </a>
</nav>

<section class="section alt">
  <div class="container">
    <div class="section-head">
      <h2 class="section-title"><span class="en">NEWS</span><span class="zh">最新公告</span></h2>
      <a class="view-more" href="news.html">查看全部 →</a>
    </div>
    <ul class="news-list" id="home-news"></ul>
  </div>
</section>

<section class="section">
  <div class="container">
    <div class="section-head">
      <h2 class="section-title"><span class="en">EVENT</span><span class="zh">近期社課・活動</span></h2>
      <a class="view-more" href="event.html">查看全部 →</a>
    </div>
    <div class="event-list" id="home-events"></div>
  </div>
</section>

<section class="section alt">
  <div class="container">
    <div class="section-head">
      <h2 class="section-title"><span class="en">GALLERY</span><span class="zh">活動相簿</span></h2>
      <a class="view-more" href="gallery.html">查看全部 →</a>
    </div>
    <div class="grid grid-4" id="home-gallery"></div>
  </div>
</section>

""")

pages["news"] = (f"NEWS 最新公告｜{SITE}", "news", page_hero("NEWS", "最新公告", "NEWS") + """
<section class="container">
  <div class="filters" id="news-filters"></div>
  <ul class="news-list" id="news-list"></ul>
</section>""")

pages["news-detail"] = (f"NEWS｜{SITE}", "news-detail", detail("news", "NEWS", "最新公告", "news.html", "公告列表"))

pages["event"] = (f"EVENT 社課活動｜{SITE}", "event", page_hero("EVENT", "社課・活動", "EVENT") + """
<section class="container">
  <div class="section-head"><h2 class="section-title"><span class="en">UPCOMING</span><span class="zh">即將舉行</span></h2></div>
  <div class="event-list" id="event-upcoming"></div>
  <div class="section-head" style="margin-top:50px"><h2 class="section-title"><span class="en">ARCHIVE</span><span class="zh">過去的社課與活動</span></h2></div>
  <div class="event-list" id="event-past"></div>
</section>""")

pages["gallery"] = (f"GALLERY 活動相簿｜{SITE}", "gallery", page_hero("GALLERY", "活動相簿", "GALLERY") + """
<section class="container">
  <div class="grid grid-4" id="gallery-grid"></div>
</section>""")

pages["gallery-detail"] = (f"GALLERY｜{SITE}", "gallery-detail", detail("gallery", "GALLERY", "活動相簿", "gallery.html", "相簿列表"))

pages["recipe"] = (f"RECIPE 食譜｜{SITE}", "recipe", page_hero("RECIPE", "社課食譜", "RECIPE") + """
<section class="container">
  <div class="grid grid-4" id="recipe-grid"></div>
</section>""")

pages["recipe-detail"] = (f"RECIPE｜{SITE}", "recipe-detail", detail("recipe", "RECIPE", "社課食譜", "recipe.html", "食譜列表"))

pages["about"] = (f"ABOUT 關於我們｜{SITE}", "about", page_hero("ABOUT", "關於我們", "ABOUT") + """
<section class="container">
  <article class="article" id="about"></article>
</section>""")

pages["event-detail"] = (f"EVENT｜{SITE}", "event-detail", detail("event", "EVENT", "社課・活動", "event.html", "社課列表"))

pages["membership"] = (f"MEMBERSHIP 成為社員｜{SITE}", "membership", page_hero("MEMBERSHIP", "成為社員", "MEMBERSHIP") + """
<section class="container" style="max-width:980px">
  <div class="article" style="max-width:none;margin-bottom:34px" id="membership-system"></div>
  <div id="membership-status"></div>
  <div id="membership-staff"></div>
</section>""")

pages["profile"] = (f"PROFILE｜{SITE}", "profile", page_hero("PROFILE", "我的資料", "PROFILE") + """
<section class="container" style="max-width:980px">
  <div id="profile"></div>
</section>""")

pages["login"] = (f"LOGIN 登入｜{SITE}", "login", page_hero("LOGIN", "登入", "LOGIN") + """
<section class="container">
  <div class="form-card" style="max-width:460px;text-align:center" id="login-step">
    <img src="assets/cupcake.svg" width="120" height="86" style="margin:0 auto 10px" alt="">
    <h3 style="font-family:var(--font-hand);font-size:1.4rem;margin-bottom:6px">歡迎來到 YUMYUM</h3>
    <p class="form-hint" style="margin-bottom:22px">用 Google 帳號登入，不用另外記密碼。<br>第一次登入就會自動建立帳號。</p>
    <button class="google-btn" id="google-login" type="button">
      <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.7 13.3l7.9 6.1C12.5 13.6 17.8 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z"/><path fill="#FBBC05" d="M10.6 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C1 16.6 0 20.2 0 24s1 7.4 2.7 10.7l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.2 0-11.5-4.1-13.4-9.8l-7.9 6.1C6.6 42.6 14.6 48 24 48z"/></svg>
      使用 Google 帳號登入
    </button>
    <p class="form-hint" style="margin-top:18px">登入即表示同意 <a href="faq.html#privacy" style="text-decoration:underline">隱私權政策</a></p>
  </div>
  <div class="form-card" style="max-width:460px" id="profile-step" hidden>
    <h3 style="font-family:var(--font-hand);font-size:1.3rem;margin-bottom:4px">第一次登入：補上基本資料</h3>
    <p class="form-hint" style="margin-bottom:18px">只需要填一次，之後報名社課就會自動帶入。</p>
    <form id="onboard-form">
      <div class="form-row"><label>Google 帳號</label><input id="o-email" readonly></div>
      <div class="form-row two">
        <div><label for="o-name">姓名<span class="req">*</span></label><input id="o-name" required></div>
        <div><label for="o-sid">學號<span class="req">*</span></label><input id="o-sid" required maxlength="10" pattern="[A-Z][0-9]{9}" autocomplete="off" placeholder="例：B124020000" title="1 個大寫英文字母＋9 位數字"></div>
      </div>
      <p class="form-hint" style="margin:-6px 0 14px">學號格式：1 個大寫英文字母＋9 位數字（小寫會自動轉大寫）。<b>學號送出後只有幹部能修改</b>，請確認無誤。</p>
      <div class="form-row"><label for="o-dept">系級<span class="req">*</span></label><input id="o-dept" required placeholder="例：資管116"></div>
      <button class="btn" type="submit" style="width:100%;justify-content:center">完成 →</button>
      <p class="form-hint" style="margin-top:10px">完成後是「非社員」。學期社員請在學期初的申請期間另外申請，沒抽中也會成為單堂社員。</p>
    </form>
  </div>
  <p class="form-hint preview-note" style="text-align:center;margin-top:16px">※ 預覽版：按下按鈕會模擬第一次用 Google 登入，也可以用左下角切換身分</p>
</section>""")

pages["faq"] = (f"FAQ 常見問題｜{SITE}", "faq", page_hero("FAQ", "常見問題", "FAQ") + """
<section class="container" style="max-width:900px">
  <p class="form-hint" style="margin-bottom:16px">身分權益與學期社員申請，請見 <a href="membership.html" style="color:var(--caramel-dark);font-weight:700">成為社員</a>。</p>
  <div id="faq-list"></div>
  <article class="article" id="privacy" style="margin-top:24px">
    <div class="article-head"><h1>隱私權政策</h1></div>
    <div class="article-body">
      <p>本社蒐集之個人資料（姓名、學號、系級、Email、手機等）僅用於社員管理、社課報名與活動通知，不會提供給第三方。</p>
      <p>如需查詢、更正或刪除個人資料，請來信聯絡社團信箱。</p>
    </div>
  </article>
</section>""")

pages["grouping"] = (f"社課分組工具｜{SITE}", "grouping", page_hero("GROUPING", "社課分組工具（幹部用）", "GROUPING") + """
<section class="container" style="max-width:900px">
  <div class="form-card" style="max-width:none">
    <div class="form-row">
      <label for="g-input">報名名單</label>
      <textarea id="g-input" rows="9" placeholder="場次	學號	姓名	想同組的人"></textarea>
      <span class="form-hint">直接從 Excel 或 Google 試算表複製貼上，欄位依序是：場次、學號、姓名、想同組的人（填姓名或學號，多人用頓號隔開）。第一列是標題的話會自動略過。</span>
    </div>
    <div class="form-row two">
      <div><label for="g-size">每組人數上限</label><input id="g-size" type="number" min="2" max="20" value="4"></div>
      <div style="align-self:end;display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn" id="g-run" type="button">產生分組 →</button>
        <button class="btn outline" id="g-sample" type="button">填入範例</button>
      </div>
    </div>
  </div>
  <div id="g-output" style="margin-top:30px"></div>
</section>""")

NOINDEX.add("grouping")

pages["members"] = (f"社員管理｜{SITE}", "members", page_hero("MEMBERS", "社員管理（幹部用）", "MEMBERS") + """
<section class="container admin-wrap">
  <div id="members"></div>
</section>""")

# Excel 匯出用的 xlsx 函式庫改成按下匯出時才下載（staff.js 的 loadXlsx），不放在頁面裡拖慢開頁
shell = json.loads(subprocess.check_output(
    ["node", str(root / "scripts/render_shell.js"), *(page for _, page, _ in pages.values())],
    encoding="utf-8",
))

for name, (title, page, body) in pages.items():
    modules = ["navigation", "data", "store", "media", "main", "member", "api", "backend"]
    if page in ("event-detail", "grouping"):
        modules.append("grouping")
    modules.append("staff")
    if page == "membership":
        modules.append("membership")
    scripts = "\n".join(f'<script defer src="{asset("js/" + m + ".js")}"></script>' for m in modules)
    preload = '<link rel="preload" as="script" integrity="sha384-52qrr4g2otI6DO3GY9aVkrMvpcIQmZsUFXzMF3SqV/x7cWDxfdXmNBaNj1lio1MV" crossorigin="anonymous" href="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/dist/umd/supabase.js">' if page in ("login", "event-detail") else ""
    head = HEAD.format(preload=preload, title=title, page=page, seo=seo_tags(name, title),
                       header=shell["headers"][page], style=asset("css/style.css"), scripts=scripts)
    html = head + body + FOOT.format(footer=shell["footer"])
    (out / f"{name}.html").write_text(html, encoding="utf-8")
    print("wrote", name)
