"""Exercise the staff application workflow with isolated preview data."""
from ux_common import b, new, go, errors, out, datetime

t = new("staff", 390)
go(t, "profile")
t.click('#profile a[href="membership.html"]')
t.wait_for_selector('[data-current-round]')
assert not t.evaluate("Store.live")


def review(name):
    t.evaluate("window.scrollTo({top:0,behavior:'instant'})")
    for w in [320, 390, 768, 1280]:
        t.set_viewport_size(dict(width=w, height=960))
        assert t.evaluate("document.documentElement.scrollWidth <= innerWidth"), (name, w)
        if w in (390, 1280):
            t.screenshot(path=out / f"{name}-{w}.png", full_page=True, animations="disabled")


def stage(n):
    assert t.get_attribute("[data-current-round]", "data-stage") == str(n)
    assert t.locator('.round-steps [aria-current=step]').count() == 1


stage(0)
assert not t.locator("#membership-system").is_visible()
assert t.locator("[data-edit-round]").is_visible()
assert t.locator(".round-questions li").count() == 3
review("setup")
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
t.set_viewport_size(dict(width=390,height=820))
t.fill(".round-apps input[type=search]", "可麗露")
assert t.locator("[data-app]:visible").count() == 1
t.click("[data-app]:visible")
assert "可麗露、生乳捲" in t.inner_text(".application-dialog")
t.click("[data-delete-app]")
t.click(".action-dialog [value=cancel]")
t.keyboard.press("Escape")
assert t.evaluate("Store.all('applications').length") == 8
t.clock.set_fixed_time(datetime.fromisoformat("2027-02-24T12:00:00+08:00"))
t.evaluate("""() => {
  const r = currentRound();
  Store.all("applications").forEach((a,i)=>Store.insert("decisions",{
    roundId:r.id,sid:a.sid,decision:i<5?"member":"single"}));
}""")
t.reload()
stage(2)
assert t.locator("[data-export=apps]").is_visible()
assert "已儲存" in t.inner_text("[data-draft-state]")
t.click("[data-publish]")
assert not t.locator(".action-dialog").count()
for i in range(3):
    t.select_option(f'[data-rank="{i}"]', f"B12400010{i+5}")
assert t.locator('#dec-member[data-dirty]').count()
t.click("[data-save-decisions]")
t.wait_for_selector("#dec-member[data-dirty]", state="detached")
assert "候補第 1 位" in t.inner_text("[data-table=applications]")
review("draft")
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
t.click("[data-fee-filter=reviewing]")
assert t.locator("[data-table=users] .grid-pick:checked").count() == 2
t.fill("[data-roster=fees] input[type=search]", "01230")
assert t.locator("[data-table=users] .grid-pick:checked").count() == 1
t.click("[data-batch]")
assert "2,000" in t.inner_text("#action-note")
t.click(".action-dialog [data-accept]")
t.get_by_text("已確認 1 筆收款").wait_for()
assert t.get_attribute("[data-fee-filter=reviewing]", "aria-pressed") == "true"
assert t.input_value("[data-roster=fees] input[type=search]") == "01230"
assert t.locator("[data-no-fees]").is_visible()
t.fill("[data-roster=fees] input[type=search]", "")
assert t.locator("[data-table=users] tbody tr:visible").count() == 1
t.click("[data-fee-filter=unpaid]")
assert t.locator("[data-table=users] tbody tr:visible").count() == 2
t.click("[data-show-roster=waiting]")
assert t.locator("[data-table=waiting] tbody tr:visible").count() == 3
assert not t.locator("[data-promote],[data-demote]").count()
t.click("[data-show-roster=fees]")
t.clock.set_fixed_time(datetime.fromisoformat("2027-03-02T12:00:00+08:00"))
t.reload()
assert t.evaluate("roundLists(currentRound()).expired") == 2
assert t.evaluate("roundLists(currentRound()).waiting.length") == 1
assert t.evaluate("roundLists(currentRound()).chosen.filter(u=>u.promoted).length") == 2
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
t.evaluate("() => { currentRound = () => null; return PAGES.membership(); }")
t.click("[data-new-round]")
assert t.locator(".modal-box [name=semester]").is_visible()
assert not errors, errors
print("Staff setup, applications, draft, fee filters, batch, waiting list and finalization OK")
b.close()
