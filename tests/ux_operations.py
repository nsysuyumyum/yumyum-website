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
t.click(".term-toggle")
t.locator(".term-list button",has_text="114-2").click()
assert not t.locator('.semester-tools,[data-recipient],[data-ops]').count()
assert '測試社員' in body(t)
assert not t.locator('[data-edit-round]').is_visible()
t.click(".term-toggle")
t.locator(".term-list button",has_text="本期").click()
assert not t.locator('[data-history]').is_visible()
go(t,'event')
t.click(".term-toggle")
t.locator(".term-list button",has_text="114-2").click()
assert t.locator('a[href*="gingerbread"]').count()==1
t.click(".term-toggle")
t.keyboard.press("End")
t.keyboard.press("Enter")
assert not t.locator('a[href*="gingerbread"]').count()
go(t,detail)
assert not t.locator('[data-archive]').count()
go(t,'members')
assert not t.locator('#members [data-k=email], #members [data-k=staffTitle], #members [data-job], #members [data-k=role] option[value=staff]').count()
assert "demo3@example.com" in t.inner_text("#members")
go(t,"news")
t.click("[data-new]")
t.select_option(".modal-box [name=type]","event")
t.fill(".modal-box [name=title]","綠色分類測試")
t.fill(".modal-box [name=body]","活動資訊")
t.click(".modal-box [type=submit]")
t.wait_for_url("**/news-detail.html?id=*")
assert t.inner_text(".article-head .badge.event")=="活動"
t.click("[data-edit]")
assert t.input_value(".modal-box [name=type]")=="event"
go(t,"news")
t.click("#news-filters [data-v=event]")
assert "綠色分類測試" in t.inner_text("#news-list")
assert not t.locator("#news-list .badge:not(.event)").count()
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
