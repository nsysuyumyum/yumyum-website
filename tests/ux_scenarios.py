"""Run from the project root with python -B tests/ux_scenarios.py. Local preview only."""
from ux_common import Path, new, go, body, errors, out, json, b, datetime

data = json.loads(Path("tests/fixtures/club_scenarios.json").read_text(encoding="utf-8"))
results = []
widths = [320, 360, 390, 401, 768, 781, 1024, 1366]

def start(role, bank=True):
    t = new(role, 390, data["clock"], bank)
    go(t, "index")
    assert t.evaluate("!Store.live && !Backend.live")
    return t

def fits(t):
    assert t.evaluate("document.documentElement.scrollWidth <= innerWidth"), t.url

def check_profile_order(t):
    assert t.locator("#profile > .member-card + .profile-grid #my-classes").count() == 1
    assert t.evaluate("""document.querySelector('.member-card').getBoundingClientRect().bottom
        <= document.querySelector('.profile-grid').getBoundingClientRect().top""")

def profiles():
    t = start("general")
    go(t, "profile")
    assert "還沒有報名紀錄" in body(t)
    check_profile_order(t)
    t.evaluate("""items => {
      for (const {id,title,date,time,place,status,createdAt,fee=0,...other} of items) {
        const c = Store.insert('classes',{...findClass('gingerbread'),id,title,fee,
          sessions:[{id:id+'1', date,time,place,capacity:10}]});
        Store.insert('registrations',{classId:id,sessionId:id+'1',userId:currentUserId(),
          status,fee,createdAt:createdAt||new Date().toISOString(),...other});
      }
    }""", data["profile"])
    t.reload()
    cards = t.locator(".session-row")
    expected = [r for r in data["profile"] if r["id"] not in ("cancelled","expired")]
    assert cards.count() == len(expected)
    for item in expected:
        card = t.locator(f'.session-row[href$="id={item["id"]}"]')
        assert card.locator(".session-meta b").text_content() == item["title"]
        expected_icons = 1 + bool(item["time"]) + bool(item["place"])
        assert card.locator(".session-date svg").count() == expected_icons
        lines = card.locator(".session-date > span").all_text_contents()
        assert lines[1:] == [v for v in (item["time"],item["place"]) if v]
        label = {"confirmed":"報名成功","held":"已保留名額","reviewing":"等待幹部對帳"}[item["status"]]
        assert ("已上課" if item["id"]=="past" else label) in card.inner_text()
    for width in widths:
        t.set_viewport_size(dict(width=width,height=840))
        fits(t)
        check_profile_order(t)
        assert cards.evaluate_all("""els => els.every(el=>{
          const cells = [...el.children].map(x=>x.getBoundingClientRect());
          return el.scrollWidth<=el.clientWidth && getComputedStyle(el.querySelector('.session-meta b')).fontSize==='20px'
            && cells.every((a,i)=>cells.slice(i+1).every(b=>a.bottom<=b.top||b.bottom<=a.top||a.right<=b.left||b.right<=a.left))
        })"""), width
        if width in (390,1366):
            t.locator(".session-list").screenshot(path=out/f"profile-{width}.png")
    for item in expected:
        go(t,"event-detail.html?id="+item["id"])
        assert t.locator("#article h1").inner_text()==item["title"]
        fits(t)
    t.context.close()
    results.append("個人頁空白、12 筆報名、8 種寬度及詳情連結")

def event(case):
    t = start(case["role"],case["expect"]!="bank")
    kind = case["expect"]
    try:
        t.evaluate("""({changes,expect,name})=>{
          const c=findClass('gingerbread');
          Object.assign(c,changes,{title:name});
          if(expect==='past') c.sessions.forEach(s=>s.date='2026-12-01');
          if(expect==='queue') {
            c.sessions[0].capacity=1;
            Store.insert('waitlist',{classId:c.id,sessionId:'g1',userId:'u-m0',status:'waiting'});
          }
          if(['mixed','full'].includes(expect)){
            for(const s of c.sessions.slice(0,expect==='mixed'?1:2)){
              s.capacity=1;
              Store.insert('registrations',{classId:c.id,sessionId:s.id,userId:'u-m1',status:'confirmed'});
            }
          }
          Store.save();
        }""",case)
        go(t,"event-detail.html?id=gingerbread")
        fits(t)
        box = t.locator("#action-box")
        if kind in ("pay","free"):
            t.locator(".session-pick").first.click()
            t.click("#reg-submit")
            t.wait_for_selector("#done-submit")
            assert t.locator("#last5").count()==int(kind=="pay")
            if kind=="pay":
                if case["role"]=="general":
                    for last,date,code in data["invalidPayments"]:
                        res=t.evaluate("([n,d])=>Api.complete(document.querySelector('#done-form').dataset.reg,'',n,d)",[last,date])
                        assert not res["ok"] and res["code"]==code,res
                t.fill("#last5","００００７")
                assert t.input_value("#last5")=="00007"
                t.fill("#reg-transfer-date","2026-12-04")
                t.fill("[name=transferHour]","12")
                t.fill("[name=transferMinute]","00")
            t.click("#done-submit")
            t.wait_for_selector("#done-submit",state="detached")
            assert ("等待幹部對帳" if kind=="pay" else "報名成功") in box.inner_text()
        elif kind in ("mixed","queue","full"):
            if kind=="queue":
                assert t.evaluate("""Store.all('waitlist').some(w=>w.userId==='u-m0' && w.sessionId==='g1' && w.status==='promoted')
                  && Store.all('registrations').some(r=>r.userId==='u-m0' && r.sessionId==='g1' && r.status==='held')""")
            assert t.locator("#wait-form").count()==1
            assert t.locator(".session-pick").count()==(0 if kind=="full" else 1)
            if kind=="full":
                t.click("#wait-form button")
                box.get_by_text("候補中",exact=True).wait_for()
            else:
                assert t.locator(".session-pick").get_attribute("data-pick")=="g2"
        elif kind=="retry":
            res=t.evaluate("""async()=>{const id=crypto.randomUUID();
              const a=await Api.register('g1',id), b=await Api.register('g1',id);
              return [a.code,b.code,Store.all('registrations').filter(r=>r.requestId===id).length]}""")
            assert res==["registered","duplicate_request",1],res
        else:
            assert not t.locator("#reg-submit").count()
            text={"countdown":"報名時間","pending":"場次還沒公布","past":"已經結束","login":"立即報名","bank":"暫停收費"}[kind]
            assert text in box.inner_text(),box.inner_text()
        fits(t)
        results.append(case["name"])
    finally:
        t.context.close()

failed=[]
for case in [None]+data["events"]:
    try:
        profiles() if case is None else event(case)
    except Exception as exc:
        failed.append(["profile" if case is None else case["name"],str(exc)[:260],exc.__traceback__.tb_next.tb_lineno])
b.close()
report={"passed":results,"failed":failed,"page_errors":errors,"widths":widths}
(out/"scenario-results.json").write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding="utf-8")
print(report)
assert not failed and not errors
