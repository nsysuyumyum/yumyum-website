"""Exercise the staff application workflow with isolated preview data."""
from ux_common import b, new, go, errors, out, datetime

t = new("staff", 390)
go(t, "profile")
t.wait_for_selector('#profile a[href="members.html"]')
assert not t.locator('#profile a', has_text="社員申請管理").count()
t.click('#profile a[href="members.html"]')
t.click('.admin-toolbar a[href="membership.html"]')
t.wait_for_selector('[data-current-round]')
assert not t.evaluate("Store.live")


def review(name):
    t.evaluate("window.scrollTo({top:0,behavior:'instant'})")
    for w in [320, 390, 768, 1280]:
        t.set_viewport_size(dict(width=w, height=960))
        assert t.evaluate("document.documentElement.scrollWidth <= innerWidth"), (name, w)
        if name in ("setup", "open"):
            assert t.locator("#round-dates .application-period").evaluate(
                "p => p.firstElementChild.offsetTop === p.lastElementChild.offsetTop"), (name, w)
        if name in ("fees","promoted"):
            assert t.locator('[data-roster=fees] .grid-frame').evaluate(
                "frame => frame.scrollWidth <= frame.clientWidth + 1"), (name, w)
        if w in (320, 390, 1280):
            t.screenshot(path=out / f"{name}-{w}.png", full_page=True, animations="disabled")


def stage(n):
    assert not t.locator('#membership-staff a[href="members.html"]').count()
    assert t.get_attribute("[data-current-round]", "data-stage") == str(n)
    assert t.locator('.round-steps [aria-current=step]').count() == 1


stage(0)
assert not t.locator("#membership-system").is_visible()
assert t.locator("[data-edit-round]").is_visible()
assert t.locator(".round-questions li").count() == 3
review("setup")
t.click(".term-toggle")
t.locator("#member-terms button", has_text="開新一輪申請").click()
assert not t.locator(".modal:visible,dialog[open],[data-management]:visible").count()
assert "申請設定" in t.inner_text(".round-editor [aria-current=step]")
assert t.locator(".round-editor .check-line input[required]").is_visible()
review("create")
assert t.locator(".round-period input[required]").count() == 2
t.click(".round-editor .staff-panel-head [data-close]")
stage(0)
t.click("[data-public-view]")
assert t.locator("#membership-system").is_visible()
assert not t.locator("[data-edit-round]").is_visible()
t.click("[data-public-view]")
t.clock.set_fixed_time(datetime.fromisoformat("2027-02-19T09:00:00+08:00"))
t.evaluate("""() => {
  const r = currentRound();
  Store.setSetting("apply",{...r,feeDue:"2027-03-01T17:30"});
  for (let i = 0; i < 8; i++) {
    const u = Store.get("users","u-m"+i);
    Store.insert("applications",{roundId:r.id,userId:u.id,sid:u.sid,name:u.name,dept:u.dept,email:u.email,
      answers:{q0:"做過幾次",q1:i===0?["可麗露","生乳捲"]:"泡芙",q2:"想學習掌握烤箱溫度，謝謝！"},
      createdAt:new Date(Date.now()-i*7100000).toISOString()});
  }
}""")
t.reload()
stage(1)
review("open")
before = t.evaluate("currentRound()")
t.click("[data-edit-round]")
assert not t.locator(".modal:visible,dialog[open]").count()
assert "申請設定" in t.inner_text(".round-editor [aria-current=step]")
assert t.input_value(".round-editor [name=semester]") == before["semester"]
assert not t.locator(".round-editor .check-line input[required]").count()
assert t.locator(".round-editor .question-card").count() == len(before["questions"])
t.fill(".round-editor [name=semester]", before["semester"] + " 更新")
t.fill(".round-editor [name=memberLimit]", "4")
t.get_by_role("button", name="更新申請設定").click()
t.wait_for_selector(".round-editor",state="detached")
stage(1)
after = t.evaluate("currentRound()")
assert after["id"] == before["id"] and after["semester"] == before["semester"] + " 更新"
assert after["memberLimit"] == 4
assert not t.locator(".round-apps details").evaluate("d=>d.open")
t.click(".round-apps summary")
assert t.locator("[data-app]:visible").count() == 8
t.set_viewport_size(dict(width=390,height=820))
assert t.locator("#round-dates .application-period > span:visible").count() == 2
assert not t.locator("#round-dates dt").nth(1).is_visible()
t.click("[data-times]")
assert t.locator("#round-dates dt").nth(1).is_visible()
t.click("[data-times]")
t.fill(".round-apps input[type=search]", "可麗露")
assert t.locator("[data-app]:visible").count() == 1
t.click("[data-app]:visible")
assert "可麗露、生乳捲" in t.inner_text(".application-dialog")
assert not t.is_enabled("[data-next-app]") and not t.is_enabled("[data-prev-app]")
t.click("[data-delete-app]")
t.click(".action-dialog [value=cancel]")
t.keyboard.press("Escape")
assert t.evaluate("Store.all('applications').length") == 8
t.fill(".round-apps input[type=search]", "泡芙")
t.locator("[data-app]:visible").first.click()
assert "1 / 7" in t.inner_text(".application-dialog footer")
t.click("[data-next-app]")
assert "2 / 7" in t.inner_text(".application-dialog footer")
assert "林怡君" in t.inner_text("#application-title")
t.screenshot(path=out / "answers-390.png", animations="disabled")
t.click("[data-prev-app]")
assert "陳雅婷" in t.inner_text("#application-title")
t.keyboard.press("Escape")
t.clock.set_fixed_time(datetime.fromisoformat("2027-02-24T12:00:00+08:00"))
t.evaluate("""() => {
  const r = currentRound();
  Store.all("applications").forEach((a,i)=>Store.insert("decisions",{
    roundId:r.id,sid:a.sid,decision:i<5?"member":"single"}));
}""")
t.reload()
stage(2)
assert t.locator(".round-apps [data-export=apps]").is_visible()
assert not t.locator("[data-copy=apps]").count()
assert not t.locator("[data-draft-state],[data-save-decisions],[data-discard-draft]").count()
assert not t.locator(".round-apps table").is_visible()
assert t.locator(".round-apps").bounding_box()["y"] < t.locator(".round-publish").bounding_box()["y"]
t.click("[data-publish]")
assert "超出 1 人" in t.inner_text("#publish-msg")
assert not t.evaluate("currentRound().published")
assert t.evaluate("Api.staffPublish(currentRound().id)")["code"] == "over_limit"
t.click("[data-edit-round]")
t.fill(".round-editor [name=memberLimit]", "6")
t.get_by_role("button", name="更新申請設定").click()
t.wait_for_selector(".round-editor",state="detached")
t.click("[data-publish]")
assert "0 位候補" in t.inner_text("#action-note")
t.click(".action-dialog [value=cancel]")
t.evaluate("""() => {
  Store.all("decisions").filter(d=>d.decision==="single").forEach((d,i)=>d.rank=i+1);
  Store.save();
}""")
t.reload()
assert not t.locator(".rank-table :is(select, button)").count()
assert t.inner_text(".rank-table summary") == "查看候補名單（3 人）"
assert not t.locator(".rank-table table").is_visible()
t.click(".rank-table summary")
assert t.locator(".rank-table table").is_visible()
assert not t.locator("#dec-member table").is_visible()
assert t.locator(".rank-table th").all_text_contents() == t.locator("#dec-member th").all_text_contents()
t.click(".rank-table summary")
assert not t.locator(".rank-table table").is_visible()
t.click(".rank-table summary")
assert t.locator(".rank-table tbody tr").count()==3
assert "B124000105" in t.inner_text(".rank-table tbody tr:first-child")
t.click(".round-apps summary")
assert "候補第 1 位" in t.inner_text("[data-table=applications] tr:has-text('B124000105')")
t.select_option("[data-app-filter]", "候補")
assert t.locator("[data-app]:visible").count() == 3
t.select_option("[data-app-filter]", "")
review("draft")
assert "B124000105" in t.inner_text(".rank-table tbody tr:first-child")
t.click("[data-publish]")
t.click(".action-dialog [data-accept]")
t.wait_for_selector("[data-finalize]")
stage(3)
assert not t.is_enabled("[data-finalize]")
t.evaluate("""() => {
  for (let i=0; i<3; i++) Store.update("users","u-m"+i,{
    feePaid:i===2, feeStatus:i===2?"paid":"reviewing",
    feeLast5:"0123"+i, feeTransferAt:"2027-02-24 10:0"+i});
}""")
t.reload()
review("fees")
t.set_viewport_size(dict(width=390,height=820))
t.click("[data-show-roster=apps]")
assert "中選" in t.inner_text("[data-table=applications]")
assert "未錄取" not in t.inner_text("[data-table=applications]")
assert not t.locator("[data-roster=apps] [data-del]").count()
t.click("[data-show-roster=fees]")
t.check("[data-table=users] th input")
assert not t.is_enabled("[data-batch]")
assert not t.locator("[data-fee-filter], [data-roster=fees] [data-copy], [data-roster=fees] [data-export]").count()
t.fill("[data-roster=fees] input[type=search]", "待對帳")
assert t.locator("[data-table=users] .grid-pick:checked").count() == 2
t.fill("[data-roster=fees] input[type=search]", "01230")
assert t.locator("[data-table=users] .grid-pick:checked").count() == 1
t.click("[data-batch]")
assert "2,000" in t.inner_text("#action-note")
t.click(".action-dialog [data-accept]")
t.get_by_text("已確認 1 筆收款").wait_for()
assert t.input_value("[data-roster=fees] input[type=search]") == "01230"
assert not t.locator("[data-no-fees]").is_visible()
assert t.locator("[data-table=users] tbody tr:visible").count() == 1
t.fill("[data-roster=fees] input[type=search]", "")
assert t.locator("[data-table=users] tbody tr:visible").count() == 5
t.click("[data-show-roster=waiting]")
assert t.locator("[data-table=waiting] tbody tr:visible").count() == 3
assert not t.locator("[data-promote],[data-demote]").count()
t.click("[data-show-roster=fees]")
t.clock.set_fixed_time(datetime.fromisoformat("2027-03-02T12:00:00+08:00"))
t.reload()
assert t.evaluate("roundLists(currentRound()).expired") == 2
assert t.locator("[data-table=users] tbody tr:visible").count() == 7
expired = t.locator("[data-table=users] tr.fee-expired")
assert expired.count() == 2 and all("繳費逾期" in row for row in expired.all_inner_texts())
assert not expired.locator(".grid-pick, select").count()
assert expired.first.evaluate("tr => {const s=getComputedStyle(tr.cells[0]); return s.opacity<1 && s.textDecorationLine==='line-through'}")
assert t.evaluate("roundLists(currentRound()).waiting.length") == 1
assert t.evaluate("roundLists(currentRound()).chosen.filter(u=>u.promoted).length") == 2
assert "3/4(四) 12:00" in t.inner_text("[data-id=u-m5]")
review("promoted")
t.click("[data-show-roster=apps]")
for state in ("已遞補", "繳費逾期・非社員"):
    t.select_option("[data-app-filter]", state)
    assert t.locator("[data-app]:visible").count() == 2
    assert state in t.inner_text("[data-table=applications]")
t.click("[data-show-roster=fees]")
for i in [1,5,6]:
    t.select_option(f'[data-id=u-m{i}] select[data-k=feeStatus]', "paid")
assert t.is_enabled("[data-finalize]")
t.click("[data-finalize]")
assert "5 位學期社員" in t.inner_text("#action-note")
t.click(".action-dialog [data-accept]")
t.wait_for_selector("[data-table=final]")
stage(4)
assert t.locator("[data-table=final] tbody tr").count() == 5
review("final")
t.click("[data-show-roster=apps]")
t.select_option("[data-app-filter]", "繳費逾期・非社員")
assert t.locator("[data-app]:visible").count() == 2
t.click(".term-toggle")
t.keyboard.press("End")
t.keyboard.press("Enter")
assert not t.locator(".round-editor .check-line input[required]").count()
t.fill(".round-editor [name=semester]", "116-1")
for name, day in [("openAt",1),("closeAt",5),("feeDue",10)]:
    t.fill(f".round-editor [name={name}]", f"2027-09-{day:02}T12:00")
t.click(".round-editor [type=submit]")
t.wait_for_selector(".round-editor",state="detached")
assert t.evaluate("currentRound().semester") == "116-1"
stage(0)
t.evaluate("() => { currentRound = () => null; return PAGES.membership(); }")
t.click("[data-new-round]")
assert t.locator(".round-editor [name=semester]").is_visible()
assert not errors, errors
print("Staff setup, applications, draft, expired fees, batch, waiting list and finalization OK")
b.close()
