from ux_common import new, go, body, errors, out, detail, b

for role in ['general','staff']:
 for w in [320,360,390]:
  t=new(role,w,bank=False)
  go(t,'event-detail.html?id=missing')
  assert '找不到' in body(t) and not t.locator('#reg-submit,#staff-class').count()
  assert t.get_by_text('回到社課列表',exact=False).count()==1
  if role=='general' and w==360:
   t.screenshot(path=out/'missing.png',full_page=True)
   (out/'missing.txt').write_text(t.url+'\n'+body(t),encoding='utf8')
  go(t,detail)
  assert t.evaluate('document.documentElement.scrollWidth<=innerWidth'),(role,w)
  if role=='staff':
   assert t.evaluate("Array.from(document.querySelectorAll('.admin-toolbar select')).every(s=>s.offsetWidth<=s.parentElement.clientWidth)")
  else:
   assert '付費報名暫停' in body(t)
  t.close()
assert not errors,errors
print("6 narrow-screen cases passed")
b.close()
