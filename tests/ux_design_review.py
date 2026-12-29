"""Capture responsive browser views for design review using local project files."""
import os
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

out = Path(os.getenv('DESIGN_OUT', 'ux-results/design-review'))
out.mkdir(parents=True, exist_ok=True)
with sync_playwright() as p:
    browser = p.chromium.launch(channel=os.getenv('UX_CHANNEL', 'msedge') or None)
    for device, width, height in [('desktop',1440,900),('tablet',820,1180),('mobile',390,844)]:
        context = browser.new_context(viewport={'width':width,'height':height}, locale='zh-TW', timezone_id='Asia/Taipei')
        def local(route):
            url = urlsplit(route.request.url)
            path = Path(url.path.lstrip('/')).resolve()
            if url.netloc != '127.0.0.1:8765' or not path.is_relative_to(Path.cwd()) or not path.is_file():
                return route.abort()
            route.fulfill(path=path)
        context.route('**/*', local)
        page = context.new_page()
        print(device, 'continuous corners', page.evaluate("CSS.supports('corner-shape', 'squircle')"))
        for name in ['index','news','event','recipe','gallery','about','faq','membership','grouping','members','profile','login']:
            page.goto(f'http://127.0.0.1:8765/{name}.html', wait_until='load')
            page.screenshot(path=str(out / f'{device}-{name}.png'), animations='disabled', full_page=name=='index')
            metrics = page.evaluate('''() => ({width:document.documentElement.clientWidth, scroll:document.documentElement.scrollWidth,
              overflow:[...document.querySelectorAll('body *')].filter(e=>{let r=e.getBoundingClientRect(),s=getComputedStyle(e);return r.width && r.right>innerWidth+2 && s.position!=='fixed' && !e.closest('.scroll')}).slice(0,8).map(e=>[e.tagName,e.className?.baseVal ?? e.className])})''')
            print(device,name,metrics)
        context.close()
        staff = browser.new_context(viewport={'width':width,'height':height}, locale='zh-TW', timezone_id='Asia/Taipei')
        staff.add_init_script("localStorage.setItem('ym-demo-role','staff')")
        staff.route('**/*', local)
        page = staff.new_page()
        for name in ['membership','members','event','event-detail?id=gingerbread']:
            page.goto(f'http://127.0.0.1:8765/{name.split("?")[0]}.html' + ('?' + name.split('?')[1] if '?' in name else ''))
            page.screenshot(path=str(out / f'{device}-staff-{name.split("?")[0]}.png'), animations='disabled', full_page=True)
        staff.close()
    browser.close()
