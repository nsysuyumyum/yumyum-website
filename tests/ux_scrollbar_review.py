from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

out = Path("ux-results/scrollbar-review")
out.mkdir(parents=True, exist_ok=True)
with sync_playwright() as p:
    browser = p.chromium.launch(channel="msedge", ignore_default_args=["--hide-scrollbars"])
    for name, width, height in [("desktop", 1440, 900), ("tablet", 820, 1180), ("mobile", 390, 844)]:
        page = browser.new_page(viewport={"width": width, "height": height})
        def local(route):
            url = urlsplit(route.request.url)
            path = Path(url.path.lstrip("/")).resolve()
            if url.netloc != "127.0.0.1:8765" or not path.is_relative_to(Path.cwd()) or not path.is_file():
                return route.abort()
            route.fulfill(path=path)
        page.route("**/*", local)
        page.goto("http://127.0.0.1:8765/index.html")
        assert page.evaluate("innerWidth === document.documentElement.clientWidth")
        thumb = page.locator(".page-scrollbar.vertical .page-scroll-thumb")
        box = thumb.bounding_box()
        assert box
        page.mouse.move(box["x"] + 3, box["y"] + 10)
        page.mouse.down()
        page.mouse.move(box["x"] + 3, box["y"] + 110, steps=8)
        page.mouse.up()
        assert page.evaluate("scrollY > 0")
        page.evaluate("window.scrollTo({top:0,behavior:'instant'})")
        page.wait_for_timeout(100)
        page.screenshot(path=str(out / f"{name}.png"))
        print(name, page.evaluate("({width:document.documentElement.clientWidth, scrollWidth:document.documentElement.scrollWidth, height:document.documentElement.scrollHeight})"))
        page.close()
    browser.close()
