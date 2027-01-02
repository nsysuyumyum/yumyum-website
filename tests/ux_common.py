from playwright.sync_api import sync_playwright
from pathlib import Path
from datetime import datetime
import json, os, sys
out=Path(os.getenv('UX_OUT', 'ux-results/content'))
out.mkdir(exist_ok=True,parents=True)
errors=[]
p=sync_playwright().start()
b=p.chromium.launch(channel=os.getenv('UX_CHANNEL', 'msedge') or None)
print(b.version)

def capture_failure(kind, error, traceback):
    # A suite may already have closed its pages. Keep the original traceback.
    try:
        pages = [page for ctx in b.contexts for page in ctx.pages if not page.is_closed()]
        for index, page in enumerate(pages[-3:]):
            try:
                page.screenshot(path=out / f"failure-{index}.png", timeout=3000)
            except Exception as exc:
                print(f"Screenshot unavailable: {exc}", file=sys.stderr)
    finally:
        sys.__excepthook__(kind, error, traceback)

if __name__ == "ux_common" and "UX_OUT" in os.environ:
    sys.excepthook = capture_failure

def new(role,w=375,date='2026-12-04T12:00:00+08:00',bank=True):
 t=b.new_context(viewport=dict(width=w,height=812),timezone_id='Asia/Taipei',locale='zh-TW').new_page()
 def local(r):
  from urllib.parse import urlsplit
  url=urlsplit(r.request.url)
  path=Path(url.path.lstrip('/')).resolve()
  # GitHub Pages serves /event from event.html.
  if url.path=='/': path=Path('index.html').resolve()
  elif not path.suffix and path.name: path=path.with_suffix('.html').resolve()
  if url.netloc!='127.0.0.1:8765' or not path.is_relative_to(Path.cwd()) or not path.is_file():return r.abort()
  if bank and url.path=='/js/data.js':
   return r.fulfill(content_type='application/javascript',body=path.read_text(encoding='utf8')+'\nObject.assign(BANK,{bank:"000",account:"00000000"});')
  r.fulfill(path=path)
 t.context.route('**/*',local)
 t.set_default_timeout(5000)
 t.clock.set_fixed_time(datetime.fromisoformat(date))
 t.add_init_script(f"if (!localStorage.getItem('ym-demo-role')) localStorage.setItem('ym-demo-role','{role}')")
 t.on('pageerror',lambda e:errors.append([t.url,str(e)]))
 return t
def go(t,url):
 t.goto('http://127.0.0.1:8765/'+('home' if url=='index' else url))
def body(t):return t.locator('body').inner_text()
detail='event-detail?id=gingerbread'

def seed_recipe(t):
    """Give the isolated preview one rasterized PDF page for recipe-detail tests."""
    t.evaluate("""() => {
        if (!Store.get('recipes','test-pdf')) Store.insert('recipes',{
            id:'test-pdf',title:'測試食譜',
            media:[{type:'image',src:document.createElement('canvas').toDataURL(),
                    pdf:{name:'fixture.pdf',page:1,pages:1}}]
        });
    }""")
