from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

out = Path('ux-results/design-review')
out.mkdir(parents=True, exist_ok=True)
with sync_playwright() as p:
    browser = p.chromium.launch(channel='msedge')
    for device, width, height in [('desktop',1440,900),('tablet',820,1180),('mobile',390,844)]:
        page = browser.new_page(viewport={'width':width,'height':height}, reduced_motion='no-preference')
        def local(route):
            url = urlsplit(route.request.url)
            path = Path(url.path.lstrip('/')).resolve()
            if url.netloc != '127.0.0.1:8765' or not path.is_relative_to(Path.cwd()) or not path.is_file():
                return route.abort()
            route.fulfill(path=path)
        page.route('**/*', local)
        page.goto('http://127.0.0.1:8765/index.html')
        assert page.locator('.section').first.evaluate("e=>getComputedStyle(e,'::before').animationName") == 'home-wave-drift'
        for time in [0, 10000]:
            page.evaluate("t=>document.getAnimations().filter(a=>a.animationName==='home-wave-drift').forEach(a=>{a.pause();a.currentTime=t})", time)
            page.screenshot(path=str(out / f'{device}-wave-{time}.png'), full_page=True)
        page.emulate_media(reduced_motion='reduce')
        assert page.locator('.section').first.evaluate("e=>getComputedStyle(e,'::before').animationName") == 'none'
        page.close()
    browser.close()
