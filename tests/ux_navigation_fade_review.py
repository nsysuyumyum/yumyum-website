from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

out = Path("ux-results/navigation-fade-review")
out.mkdir(parents=True, exist_ok=True)
with sync_playwright() as p:
    browser = p.chromium.launch(channel="msedge")
    for device, width, height in [("desktop", 1440, 900), ("tablet", 820, 1180), ("mobile", 390, 844)]:
        page = browser.new_page(viewport={"width": width, "height": height}, reduced_motion="no-preference")
        def local(route):
            url = urlsplit(route.request.url)
            path = Path(url.path.lstrip("/")).resolve()
            if url.netloc != "127.0.0.1:8765" or not path.is_relative_to(Path.cwd()) or not path.is_file():
                return route.abort()
            route.fulfill(path=path)
        page.route("**/*", local)
        page.goto("http://127.0.0.1:8765/index.html")
        page.mouse.move(width - 20, height - 20)
        page.evaluate("window.scrollTo({top:25,behavior:'instant'})")
        nav = page.locator(".main-nav")
        if width > 780:
            page.wait_for_function("""() => document.querySelector('#site-header').classList.contains('folded')
                && getComputedStyle(document.querySelector('.main-nav')).opacity === '0'
                && document.querySelector('.header-icing .drip').getBoundingClientRect().bottom <= 0""")
            assert page.locator(".header-top .logo").evaluate("e => getComputedStyle(e).opacity") == "0"
            assert page.locator(".account-links a").is_visible()
            page.screenshot(path=str(out / f"{device}-fade.png"))
            page.mouse.move(width / 2, 20)
        else:
            page.locator(".menu-toggle").click()
        page.wait_for_function("""() => {
          const nav=document.querySelector('.main-nav');
          const icing=document.querySelector('.header-icing').getBoundingClientRect();
          const drip=document.querySelector('.header-icing .drip').getBoundingClientRect();
          return getComputedStyle(nav).opacity==='1' && icing.top>=-0.1 &&
            nav.getBoundingClientRect().bottom<=icing.bottom+0.1 &&
            Math.abs(icing.bottom-drip.top-1)<0.1;
        }""")
        assert nav.locator("a").first.evaluate("e => getComputedStyle(e).opacity") == "1"
        page.screenshot(path=str(out / f"{device}-reveal.png"))
        page.close()
    browser.close()
