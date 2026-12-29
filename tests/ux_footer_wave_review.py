from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

out = Path("ux-results/footer-wave-review")
out.mkdir(parents=True, exist_ok=True)
pages = ["index", "news", "news-detail", "event", "event-detail", "gallery",
         "gallery-detail", "recipe", "recipe-detail", "about", "membership",
         "profile", "login", "faq", "grouping", "content", "members"]
with sync_playwright() as p:
    browser = p.chromium.launch(channel="msedge")
    for device, width, height in [("desktop", 1440, 900), ("tablet", 820, 1180), ("mobile", 390, 844)]:
        page = browser.new_page(viewport={"width": width, "height": height}, reduced_motion="reduce")
        def local(route):
            url = urlsplit(route.request.url)
            path = Path(url.path.lstrip("/")).resolve()
            if url.netloc != "127.0.0.1:8765" or not path.is_relative_to(Path.cwd()) or not path.is_file():
                return route.abort()
            route.fulfill(path=path)
        page.route("**/*", local)
        for name in pages:
            page.goto(f"http://127.0.0.1:8765/{name}.html")
            footer = page.locator(".site-footer")
            assert footer.count() == 1, name
            assert footer.evaluate("e => getComputedStyle(e, '::before').content") != "none", name
            assert footer.locator(".drip").evaluate("e => getComputedStyle(e).display") == "none", name
            if name in ["index", "event", "login"]:
                footer.scroll_into_view_if_needed()
                page.screenshot(path=str(out / f"{device}-{name}.png"))
        page.close()
    browser.close()
