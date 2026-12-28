from ux_common import b, new, go, detail, errors, body

t = new("staff", 390)
t.on("dialog", lambda d: d.accept())
go(t, "membership")
assert not t.evaluate("Store.live")
t.evaluate('''()=>{
 const r=currentRound();
 Store.setSetting('rounds',[{...r,id:"prev",semester:"114-2",finalized:true}]);
 Store.insert("applications",{roundId:"prev",name:"測試社員",sid:"B123456789",result:"member"});
 findClass("gingerbread").roundId="prev";
 Store.save();
}''')
t.reload()
t.select_option('[data-term]', 'prev')
assert t.locator('[data-history] a').count()==1
t.locator('[data-history] summary').first.click()
assert '測試社員' in body(t)
assert not t.locator('[data-edit-round]').is_visible()
t.select_option('[data-term]', t.evaluate('currentRound().id'))
t.click('[data-ops] summary')
t.select_option('[data-recipient]',index=1)
t.click('[data-mode=test]')
t.wait_for_selector('[data-mode=live]')
assert t.evaluate("!!Store.setting('recipient')")
for w in [320,390,768,1366]:
    t.set_viewport_size(dict(width=w,height=812))
    assert t.evaluate('document.documentElement.scrollWidth<=innerWidth'),w
t.click('[data-mode=live]')
assert not t.evaluate("Store.setting('recipient')")
print('term switch, history, email mode, 4 widths OK')
go(t,detail)
t.click('[data-archive]')
t.get_by_text('解除封存',exact=True).wait_for()
t.reload()
assert t.evaluate('findClass("gingerbread").archived')
t.evaluate("localStorage.setItem('ym-demo-role','general')")
t.reload()
assert not t.locator('#reg-form,#wait-form,[data-archive]').count()
assert '已封存' in body(t)
assert t.evaluate("Api.register('g1','abc')")['code']=='archived'
go(t,'event')
assert t.locator('#event-past a[href*="gingerbread"]').count()==1
t.evaluate("localStorage.setItem('ym-demo-role','staff')")
go(t,detail)
t.click('[data-archive]')
t.wait_for_selector('#add-reserved',state='attached')
assert not t.evaluate('findClass("gingerbread").archived')
print('archive and reopen OK')
go(t,'news')
t.evaluate('''()=>{Store.insert('news',{id:'temp',title:'待還原公告',date:'2026.12.01',type:'notice',body:'測試'});Store.remove('news','temp')}''')
t.click('#content-bin summary')
t.click('[data-restore]')
t.wait_for_load_state('load')
assert t.evaluate("Store.get('news','temp').title")=='待還原公告'
assert not errors,errors
print('recycle restore OK')
b.close()