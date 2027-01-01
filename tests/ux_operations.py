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
assert '測試社員' in t.inner_text('[data-table=pastMembers]')
assert '測試社員' in t.inner_text('[data-table=pastApps]')
assert not t.locator('[data-history] table :is(input,textarea,select,button:not(.grid-sort))').count()
assert not t.locator('[data-edit-round]').is_visible()
t.click(".term-toggle")
t.locator("#member-terms button",has_text="開新一輪申請").click()
t.click(".round-editor .staff-panel-head [data-close]")
assert t.input_value("[data-term]") == "prev"
assert t.locator("[data-history]").is_visible()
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
t.click('#members .grid-sort')
assert t.locator('#members th[aria-sort=ascending]').count()==1
t.select_option('#members .grid-tools select','3')
t.fill('#members .grid-tools input','demo3@example.com')
t.check('#members th input[type=checkbox]')
assert t.locator('#members .grid-pick:checked').count()==1
assert t.is_enabled('#members [data-picked]')
with t.expect_download() as download:
    t.click('#members [data-picked]')
file=download.value
assert '_已選' in file.suggested_filename
if file.suggested_filename.endswith('.csv'):
    rows=file.path().read_text(encoding='utf-8-sig').splitlines()
    assert len(rows)==2 and 'demo3@example.com' in rows[1]
t.fill('#members .grid-tools input','not-in-list')
assert not t.locator('#members .grid-pick:checked').count()
assert not t.is_enabled('#members [data-picked]')
go(t,"about")
t.locator(".staff-bar button, [data-edit]").first.click()
box=t.locator(".rich-edit")
box.fill("社團介紹")
t.reload()
t.click("[data-edit]")
t.get_by_text("還原草稿",exact=True).click()
assert box.inner_text()=="社團介紹"
box.press("Control+a")
t.click('[data-cmd=link]')
t.fill('.rich-link input','https://example.org/info')
t.click('.rich-link button.dark')
t.wait_for_selector('.rich-edit a[href="https://example.org/info"]')
box.press("Control+a")
t.select_option('.rich-tools select[aria-label="底色"]','#fff0a6')
t.select_option('.rich-tools select[aria-label="行距"]','2')
box.press("Control+End")
t.click('[data-cmd=image]')
t.fill('.rich-link input[type=url]','https://example.org/cake.png')
t.fill('.rich-link input[type=text]','測試圖片')
t.click('.rich-link button.dark')
t.wait_for_selector('.rich-edit img',state='attached')
t.click('.modal-box [type=submit]')
t.wait_for_selector('#about a[href="https://example.org/info"]')
assert "社團介紹" in t.inner_text("#about")
assert t.locator('#about img[alt=測試圖片]').count()
assert t.locator('#about [style*="line-height"]').count()
assert t.locator('#about [style*="background-color"]').count()
assert not t.evaluate("Object.keys(localStorage).some(k=>k.startsWith('ym-draft-v1:'))")
go(t,"news")
t.click("[data-new]")
t.select_option(".modal-box [name=type]","event")
t.fill(".modal-box [name=title]","綠色分類測試")
editor = t.locator(".modal-box .rich-edit")
editor.fill("活動資訊")
editor.press("Control+a")
t.click('.rich-tools [data-cmd="bold"]')
t.select_option('.rich-tools select[aria-label="字色"]','#526629')
assert t.input_value(".modal-box [name=body]").startswith("YY1:")
t.click(".modal-box [type=submit]")
t.wait_for_url("**/news-detail.html?id=*")
assert t.inner_text(".article-head .badge.event")=="活動"
assert t.locator(".rich-view").inner_text()=="活動資訊"
assert t.locator(".rich-view").evaluate("e=>Array.from(e.querySelectorAll('*')).some(el=>getComputedStyle(el).color==='rgb(82, 102, 41)' && +getComputedStyle(el).fontWeight>=600)")
t.click("[data-edit]")
assert t.locator(".modal-box .rich-edit").inner_text()=="活動資訊"
assert t.input_value(".modal-box [name=type]")=="event"
go(t,"news")
for category,color in [("notice","rgb(242, 212, 92)"),("event","rgb(184, 201, 106)")]:
    f=t.locator(f"#news-filters [data-v={category}]")
    f.click()
    t.wait_for_function("([category,color])=>getComputedStyle(document.querySelector('#news-filters [data-v='+category+'].active')).backgroundColor===color",arg=[category,color])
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
t=new('staff',390)
go(t,'membership')
assert not t.evaluate('Store.live')
t.evaluate('''()=>{
 const r=currentRound();
 Store.setSetting("apply",{...r,published:true,finalized:false,semesterFee:1200,publishedAt:new Date().toISOString()});
 for(const id of ['u-general','u-single']){
  const u=Store.get('users',id);
  Store.update('users',id,{feePaid:false,feeLast5:"00123",feeTransferAt:"2026-12-04 10:00",feeStatus:"reviewing"});
  Store.insert('decisions',{roundId:r.id,sid:u.sid,decision:'member'});
 }
 Store.save()
}''')
t.reload()
t.check('table[data-table=users] th input')
t.click('[data-batch]')
assert '2,400' in t.inner_text('#action-note')
t.click('.action-dialog [value=cancel]')
assert t.evaluate("roundLists(currentRound()).chosen.every(x=>x.feeStatus==='reviewing')")
t.click('[data-batch]')
t.click('.action-dialog [data-accept]')
t.get_by_text('已確認 2 筆收款').wait_for()
assert t.evaluate("roundLists(currentRound()).chosen.filter(x=>x.feeStatus==='paid').length===2")
assert not t.evaluate("currentRound().finalized")
t.evaluate("roundLists(currentRound()).chosen.forEach(u=>Store.update('users',u.id,{feePaid:false,feeStatus:'reviewing'}))")
t.evaluate("Store.save()")
t.reload()
t.check('table[data-table=users] th input')
t.click('[data-batch]')
t.evaluate("Store.update('users',roundLists(currentRound()).chosen[1].id,{feeLast5:'00999'})")
t.click('.action-dialog [data-accept]')
t.get_by_text('已確認 1 筆，資料已變更').wait_for()
assert t.evaluate("roundLists(currentRound()).chosen.find(x=>x.feeLast5==='00123').feeStatus==='paid'")
assert t.evaluate("roundLists(currentRound()).chosen.find(x=>x.feeLast5==='00999').feeStatus==='reviewing'")
assert not errors,errors
b.close()
