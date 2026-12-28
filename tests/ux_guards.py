from ux_common import b, new, go, detail, errors, datetime

def page(role, url, date='2026-12-04T12:00:00+08:00'):
    t = new(role,390,date)
    go(t,url)
    assert not t.evaluate('Store.live')
    return t

t = page('staff','membership','2027-02-24T12:00:00+08:00')
sid = t.evaluate("""()=>{const u=Store.get('users','u-general');
Store.insert('applications',{roundId:currentRound().id,userId:u.id,sid:u.sid,name:u.name,answers:[]});
return u.sid}""")
t.reload()
t.fill('#dec-member',sid+'\nabc')
assert '第 2 行' in t.inner_text('#decision-count')
t.click('[data-save-decisions]')
assert '第 2 行' in t.inner_text('#publish-msg')
t.fill('#dec-member',sid+'\n'+sid)
assert '重複 1' in t.inner_text('#decision-count')
t.click('[data-save-decisions]')
t.wait_for_selector("#dec-member[data-dirty]",state="detached")
t.reload()
assert t.input_value('#dec-member') == sid
t.fill('#dec-member','')
t.click('[data-publish]')
assert '不能公布' in t.inner_text('#publish-msg')
t.once('dialog',lambda d:d.accept())
t.reload()
assert t.input_value('#dec-member') == sid and not t.evaluate('currentRound().published')
t.click('[data-publish]')
assert not t.evaluate('currentRound().published')
t.click(".action-dialog [data-accept]")
t.wait_for_selector('[data-publish]',state='detached')
assert t.evaluate('currentRound().published')
print('draft, invalid lines, duplicates, confirmation OK')

t=page('staff','membership')
t.locator('[data-edit-round]').first.evaluate('e=>e.click()')
for k,v in [('openAt','2027-02-18T12:00'),('closeAt','2027-02-17T12:00')]:
    t.fill('.modal-box [name='+k+']',v)
t.click('.modal-box [type=submit]')
assert t.locator('.modal-box').count() and t.evaluate('currentRound().openAt < currentRound().closeAt')
t.click('.modal-box [data-close]')
assert t.locator('.action-dialog [autofocus]').evaluate('e=>document.activeElement===e')
t.keyboard.press("Escape")
t.wait_for_selector(".action-dialog",state="detached")
assert t.locator('.modal-box').count()
print('date ordering and discard prompt OK')

t=page('guest','login')
t.click('#google-login')
t.fill('#o-name','   ')
t.fill('#o-dept','　')
t.fill('#o-sid','b123456789')
t.click('#onboard-form button')
assert t.input_value('#o-name')==''
t.fill('#o-name','測試')
t.click('#onboard-form button')
assert t.input_value('#o-dept')==''
t.fill('#o-dept','測試系')
t.click('#onboard-form button')
t.wait_for_url('**/profile.html')
print('whitespace OK')

t=page('staff',detail)
t.evaluate("()=>{findClass('gingerbread').sessions[0].capacity=2;Store.save()}")
t.reload()
def insert(name,sid=''):
    t.locator('#reserved-name').evaluate("e=>{for(let d=e.closest('details');d;d=d.parentElement.closest('details'))d.open=true}")
    t.fill('#reserved-name',name)
    t.fill('#reserved-sid',sid)
    t.click('#add-reserved button')
    t.wait_for_timeout(100)

count="Store.all('registrations').filter(x=>x.sessionId==='g1'&&x.kind==='reserved').length"
insert('測試','b123456789')
insert('其他','B123456789')
assert t.evaluate(count)==1
insert('測試')
assert '同名' in t.inner_text('.action-dialog')
t.click('.action-dialog [value=cancel]')
assert t.evaluate(count)==1
insert('第二')
insert('第三')
assert t.evaluate(count)==2
print('duplicate SID, same name, full OK')

t=page('general',detail,'2026-12-04T23:59:55+08:00')
t.locator('.session-pick').first.click()
t.click('#reg-submit')
t.wait_for_selector('#done-submit')
t.clock.set_fixed_time(datetime.fromisoformat('2026-12-05T00:01:00+08:00'))
t.fill('#last5','００００７')
for day,h,m in [('04','23','58'),('05','00','02'),('05','00','00')]:
    t.focus('#reg-transfer-date')
    t.fill('#reg-transfer-date','2026-12-'+day)
    t.fill('[name=transferHour]',h)
    t.fill('[name=transferMinute]',m)
    if m=='00':
        t.evaluate("()=>{window.realComplete=Api.complete;Api.complete=async()=>{throw Error('offline')}}")
    t.click('#done-submit')
    if m!='00':
        assert t.inner_text('#done-msg')
t.wait_for_selector('#done-submit:enabled')
assert t.input_value('#last5')=='00007' and t.input_value('#reg-transfer-date')=='2026-12-05'
t.evaluate("Api.complete=window.realComplete")
t.click('#done-submit')
t.wait_for_selector('#done-submit',state='detached')
assert t.evaluate("Store.all('registrations').some(x=>x.last5==='00007'&&x.status==='reviewing')")
print('midnight, early, future, offline retry OK')
assert not errors,errors
b.close()
