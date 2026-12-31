"""Local Edge preview, no live accounts or mail."""
from ux_common import new,go,b,errors,datetime,detail

t=new("general",390)
go(t,detail)
t.click("[data-pick=g1]")
t.click("#reg-submit")
t.wait_for_selector("#done-form")
go(t,"profile")
for width in [320,390,768,1366]:
    t.set_viewport_size(dict(width=width,height=800))
    assert t.evaluate("""()=>{
      const box=e=>e.getBoundingClientRect();
      const row=document.querySelector(".resume-row"),card=row.previousElementSibling;
      const badge=box(card.querySelector(".event-status"));
      const a=box(row.firstElementChild),b=box(row.lastElementChild);
      return badge.top-box(card).top<18 && box(card).right-badge.right<20 && a.right<=b.left &&
        a.bottom>b.top && b.bottom>a.top && document.documentElement.scrollWidth<=innerWidth;
    }"""),width
t=new("staff",390,"2027-02-24T12:00:00+08:00")
go(t,"membership")
t.evaluate("""()=>{
  const r=currentRound();
  Store.setSetting("apply",{...r,feeDue:"2027-03-01T17:30"});
  for(let i=0;i<13;i++){
    const u=Store.get("users","u-m"+i);
    Store.insert("applications",{roundId:r.id,userId:u.id,sid:u.sid,name:u.name,email:u.email,answers:{}});
    Store.insert("decisions",{roundId:r.id,sid:u.sid,decision:i<2?"member":"single"});
  }
}""")
t.reload()
t.wait_for_selector("[data-rank]")
assert t.locator("[data-rank]").count()==10
for i in range(10):
    t.select_option(f"[data-rank='{i}']",index=i+1)
t.click("[data-save-decisions]")
t.wait_for_function("Store.all('decisions').filter(d=>d.rank).length===10")
t.reload()
assert t.locator("[data-rank='9']").input_value()
t.click("[data-publish]")
t.click(".action-dialog [data-accept]")
t.wait_for_selector("[data-finalize]")
t.evaluate("Store.update('users','u-m1',{feeStatus:'reviewing'})")
t.clock.set_fixed_time(datetime.fromisoformat("2027-03-01T17:30:00+08:00"))
t.reload()
t.wait_for_selector("[data-finalize]")
assert t.evaluate("""()=>{
  const list=roundLists(currentRound());
  return list.expired===1 && list.chosen.length===2 && list.chosen.some(u=>u.payBy==="2027-03-03T17:30:00")
    && list.waiting[0].rank===2 && list.singles===10;
}""")
assert not errors,errors
b.close()
print("Profile, ranked draft, publication, expiry and 48-hour offer passed")
