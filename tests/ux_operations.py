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
assert not t.locator('.semester-tools,[data-recipient],[data-ops]').count()
assert '測試社員' in body(t)
assert not t.locator('[data-edit-round]').is_visible()
t.select_option('[data-term]', t.evaluate('currentRound().id'))
assert not t.locator('[data-history]').is_visible()
go(t,'event')
t.select_option('[data-event-term]', 'prev')
assert t.locator('a[href*="gingerbread"]').count()==1
t.select_option('[data-event-term]', '')
assert not t.locator('a[href*="gingerbread"]').count()
go(t,detail)
assert not t.locator('[data-archive]').count()
go(t,'news')
assert not t.locator('#content-bin').count()
go(t,'content')
t.click('[data-section=mail]')
t.click('#mail-delivery summary')
t.select_option('[data-recipient]',index=1)
t.click('[data-mode=test]')
t.click(".action-dialog [data-accept]")
t.wait_for_selector('[data-mode=live]')
assert t.evaluate("!!Store.setting('recipient')")
for w in [320,390,768,1366]:
    t.set_viewport_size(dict(width=w,height=812))
    assert t.evaluate('document.documentElement.scrollWidth<=innerWidth'),w
t.click('[data-mode=live]')
t.click(".action-dialog [data-accept]")
t.wait_for_selector("[data-mode=live]",state="detached")
assert not t.evaluate("Store.setting('recipient')")
print('term switch, history, email mode, 4 widths OK')
t.click('[data-section=brand]')
assert not t.locator('#mail-delivery').is_visible()
assert not errors,errors
b.close()
