from ux_common import seed_recipe, Path, new, go, body, errors, out, json, b

rows=[]
for role in ['guest','general','single','member','staff']:
 t=new(role)
 for w in [360,1366]:
  t.set_viewport_size(dict(width=w,height=800))
  for f in sorted(Path('.').glob('*.html')):
   url=f.stem
   if url.endswith('-detail'):
    if url=="recipe-detail":seed_recipe(t)
    go(t,url[:-7])
    url=t.locator('a[href*="'+url+'.html?"]').first.get_attribute('href')
   go(t,url)
   if url=="login" and role!="guest":t.wait_for_url("**/profile.html")
   t.wait_for_timeout(130)
   assert body(t).strip()
   if "-detail.html" in url:assert t.locator("#article h1, #staff-class h3").count(),(role,url)
   if url=="index":
    hero = t.locator('#hero-primary')
    assert hero.count() == 1
    assert hero.get_attribute('href') == ('login.html' if role=='guest' else 'profile.html')
    assert hero.inner_text() == ('Login' if role=='guest' else 'My Profile')
    assert t.locator('.hero-actions a').count() == 1
    assert not t.locator('.hero-intro').count()
    assert t.locator('#home-events').bounding_box()['y'] < t.locator('#home-news').bounding_box()['y']
   if url.startswith("event-detail") and role=="staff":
    assert t.evaluate("Array.from(document.querySelectorAll('.admin-toolbar select')).every(s=>s.offsetWidth<=s.parentElement.clientWidth)")
    t.screenshot(path=out/("admin-mobile.png" if w==360 else "admin.png"),full_page=True)
   issues=t.evaluate("""()=>[document.documentElement.scrollWidth-innerWidth,Array.from(document.querySelectorAll('button,a,input,select,textarea')).filter(e=>e.getBoundingClientRect().width&&!e.innerText.trim()&&!e.textContent.trim()&&!e.ariaLabel&&!e.title&&!e.labels?.length&&!e.querySelector('img[alt]')).map(e=>e.outerHTML.slice(0,85)),Array.from(document.images).filter(e=>e.complete&&!e.naturalWidth).length]""")
   rows.append([role,w,url,t.url.split('/')[-1],*issues,body(t)])
   if issues[0] or issues[2]:print(role,w,url,issues[0],issues[2])
   if w==360 and ((role=='staff' and f.stem in ['members','grouping']) or (role=='guest' and f.stem in ['index','event','login','faq'])):t.screenshot(path=out/(role+f.stem+'.png'))
 t.close()
 (out/'matrix.json').write_text(json.dumps(rows,ensure_ascii=False),encoding='utf8')
print("matrix",len(rows),"errors",errors)
assert len(rows)==5*2*len(list(Path(".").glob("*.html")))
assert not errors
assert not any(r[4] or r[5] or r[6] for r in rows)
b.close()
