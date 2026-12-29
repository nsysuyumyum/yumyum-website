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
NOINDEX = {"login", "profile", "members", "content"}  # 不需要被搜尋到的頁面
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
<body data-page="{page}"{admin}>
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
<section class="hero container">
  <div class="slide s-cream hero-card">
    <div>
      <span class="slide-tag">YUMYUM</span>
      <h2>中山大學<br>甜點研究社</h2>
      <p class="hero-intro">從攪拌到出爐，和我們一起學做甜點。</p>
      <div class="hero-actions">
        <a href="event.html" class="btn" id="hero-primary">查看近期活動 →</a>
        <a href="membership.html" class="view-more">了解社員制度</a>
      </div>
    </div>
    <div aria-hidden="true" class="art-wrap" style="color:var(--choco)"><div class="art" data-art="cupcake"></div></div>
  </div>
</section>

<section class="section alt">
  <div class="container">
    <div class="section-head">
      <h2 class="section-title"><span class="en">EVENT</span><span class="zh">近期活動報名</span></h2>
      <a class="view-more" href="event.html">全部活動 →</a>
    </div>
    <div class="event-list" id="home-events"></div>
  </div>
</section>

<section class="section">
  <div class="container">
    <div class="section-head">
      <h2 class="section-title"><span class="en">NEWS</span><span class="zh">最新公告</span></h2>
      <a class="view-more" href="news.html">全部公告 →</a>
    </div>
    <ul class="news-list" id="home-news"></ul>
  </div>
</section>

<section class="section alt">
  <div class="container">
    <div class="section-head">
      <h2 class="section-title"><span class="en">GALLERY</span><span class="zh">活動相簿</span></h2>
      <a class="view-more" href="gallery.html">全部相簿 →</a>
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

pages["event"] = (f"EVENT 活動報名｜{SITE}", "event", page_hero("EVENT", "活動報名", "EVENT") + """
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

pages["event-detail"] = (f"EVENT｜{SITE}", "event-detail", detail("event", "EVENT", "活動報名", "event.html", "活動報名"))

pages["membership"] = (f"MEMBERSHIP 成為社員｜{SITE}", "membership", page_hero("MEMBERSHIP", "成為社員", "MEMBERSHIP") + """
<section class="container" style="max-width:980px">
  <div id="membership-status"></div>
  <div class="article" style="max-width:none;margin-top:24px" id="membership-system"></div>
  <div id="membership-staff"></div>
</section>""")

pages["profile"] = (f"PROFILE｜{SITE}", "profile", page_hero("PROFILE", "我的資料", "PROFILE") + """
<section class="container" style="max-width:980px">
  <div id="profile"></div>
</section>""")

pages["login"] = (f"LOGIN 登入｜{SITE}", "login", page_hero("LOGIN", "登入", "LOGIN") + """
<section class="container">
  <div class="form-card" style="max-width:460px;text-align:center" id="login-step">
    <div style="color:var(--caramel);width:80px;margin:0 auto 10px" data-art="cupcake"></div>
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
      <div class="form-row"><label for="o-email">Google 帳號</label><input id="o-email" readonly></div>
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
  <p class="form-hint preview-note" style="text-align:center;margin-top:16px">※ 預覽版：按下按鈕會模擬第一次用 Google 登入，也可以用頁尾切換身分</p>
</section>""")

pages["faq"] = (f"FAQ 常見問題｜{SITE}", "faq", page_hero("FAQ", "常見問題", "FAQ") + """
<section class="container" style="max-width:900px">
  <div id="faq-tools"></div>
  <p class="form-hint" style="margin-bottom:16px">身分權益與學期社員申請，請見 <a href="membership.html" style="color:var(--caramel-dark);font-weight:700">成為社員</a>。</p>
  <div id="faq-list"></div>
  <article class="article" id="privacy" style="margin-top:24px">
    <div class="article-head"><h1>隱私權政策</h1></div>
    <div class="article-body">
      <p>中山大學甜點研究社（以下稱本社）在這裡說明，當你瀏覽網站、申請入社、報名活動或查看相簿時，我們會使用哪些資料，以及你可以如何管理自己的資料。</p>
      <h2>一、適用範圍</h2>
      <p>本政策適用於本社在此網站提供的服務。你可以直接瀏覽公告、社課資訊和公開相簿，無須先登入或填寫社員資料。</p>
      <h2>二、我們蒐集哪些資料、如何使用</h2>
      <ul>
        <li><strong>瀏覽網站</strong>　網站主機可能記錄 IP 位址、連線時間、瀏覽器及請求的頁面，用於維護服務及排查異常。</li>
        <li><strong>登入與入社</strong>　我們使用 Google 帳號識別碼、電子信箱、姓名、學號和系級辨識帳號、核對資格。申請入社時，也會使用你填寫的問卷答案處理申請和聯繫。</li>
        <li><strong>社課與活動</strong>　我們使用報名場次、候補及錄取紀錄、分組意願和出席資料安排活動、管理名額及寄送通知。</li>
        <li><strong>繳費對帳</strong>　我們使用應繳金額、匯款帳號末五碼、匯款日期與時間核對款項、更新繳費狀態。請勿在表單中填寫網銀密碼或驗證碼。</li>
      </ul>
      <p>你可以選擇不提供資料。缺少必要資料時，我們可能無法完成身分確認、入社申請、活動報名或對帳。</p>
      <h2>三、活動照片與相簿</h2>
      <p>公開相簿中的照片可由任何人瀏覽。活動限定相簿只開放給該活動報名已確認的參與者及具管理權限的幹部。請勿轉傳限定照片或圖片連結。如希望移除含有你肖像的照片，請提供相簿名稱及照片位置，方便我們處理。</p>
      <h2>四、資料保護與保存</h2>
      <p>幹部依職務權限存取社務所需資料。本社使用 Google 提供登入及郵件服務，並使用 Supabase 管理帳號、資料庫和檔案。服務供應商可能在臺灣以外的地區處理資料。</p>
      <p>本社依社員管理、活動辦理、帳務核對及處理爭議的需要保存相關紀錄。除提供上述服務、取得你的同意或依法須提供的情形外，本社不會將你的個人資料提供給其他人。</p>
      <h2>五、外部網站</h2>
      <p>從本站前往 Instagram、雲端相簿或其他外部網站後，該服務如何使用你的資料，請參閱其隱私權政策。</p>
      <h2>六、Cookie 與瀏覽器儲存</h2>
      <p>本站及登入服務可能透過 Cookie 或瀏覽器本機儲存維持登入狀態、暫存網站資料。你可以在瀏覽器設定中封鎖或清除這些資料，部分功能可能因此無法使用或需要重新登入。使用共用裝置時，請記得登出。</p>
      <h2>七、查詢、更正或刪除資料</h2>
      <p>如需查詢、閱覽、取得複本、補充或更正個人資料，或希望停止蒐集、處理、利用或刪除資料，請寄信至 <a href="mailto:nsysuyumyum@gmail.com">nsysuyumyum@gmail.com</a>。請說明要處理的項目，我們會先核對身分，再回覆處理結果。</p>
      <h2>八、政策更新</h2>
      <p>本社會依網站功能及社務需求修訂本政策，並在本頁公布最新內容。</p>
    </div>
  </article>
</section>""")

pages["grouping"] = (f"社課分組工具｜{SITE}", "grouping", page_hero("GROUPING", "社課分組工具（幹部用）", "GROUPING") + """
<section class="container" style="max-width:900px">
  <div class="form-card" style="max-width:none">
    <div class="form-row">
      <label for="g-input">報名名單</label>
      <textarea id="g-input" rows="9" placeholder="場次	學號	姓名	想同組的人"></textarea>
      <span class="form-hint">從試算表貼上場次、學號、姓名、想同組的人。多人用頓號隔開，第一列標題會自動略過。</span>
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

pages["content"] = (f"網站內容管理｜{SITE}", "content", page_hero("CONTENT", "網站內容管理", "CONTENT") + """
<section class="container" id="cms"></section>""")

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
    modules = ["navigation", "scrollbars", "data", "store", "media", "main", "member", "api", "backend", "pickers"]
    if page == "event-detail":
        modules.append("registration")
    if page in ("event-detail", "grouping"):
        modules.append("grouping")
    modules.append("content")
    admin = ""
    if page in ("about", "news", "news-detail", "gallery", "gallery-detail", "recipe", "recipe-detail",
                "event", "event-detail", "members", "membership"):
        extra = {"event":"events", "event-detail":"events", "members":"members", "membership":"membership"}.get(page)
        files = ["staff"] + (["staff-" + extra] if extra else [])
        admin = ' data-admin="' + " ".join(asset("js/" + m + ".js") for m in files) + '"'
    if page in ("content", "faq"):
        if page == "content": modules.append("mail-preview")
        modules.append("content-editor")
    if page == "membership":
        modules.append("membership")
    scripts = "\n".join(f'<script defer src="{asset("js/" + m + ".js")}"></script>' for m in modules)
    preload = '<link rel="preload" as="script" integrity="sha384-52qrr4g2otI6DO3GY9aVkrMvpcIQmZsUFXzMF3SqV/x7cWDxfdXmNBaNj1lio1MV" crossorigin="anonymous" href="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/dist/umd/supabase.js">' if page in ("login", "event-detail") else ""
    head = HEAD.format(admin=admin, preload=preload, title=title, page=page, seo=seo_tags(name, title),
                       header=shell["headers"][page], style=asset("css/style.css"), scripts=scripts)
    body = body.replace('data-art="cupcake"></div>', 'data-art="cupcake">' + shell["cupcake"] + '</div>')
    html = head + body + FOOT.format(footer=shell["footer"])
    (out / f"{name}.html").write_text(html, encoding="utf-8")
    print("wrote", name)
