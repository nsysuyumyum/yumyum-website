"""Local-only UX checks for discovery, resuming a hold and reconciliation."""
from ux_common import b, new, go, detail, out, errors, datetime


def capture(t, name):
    t.wait_for_timeout(650)
    assert t.evaluate("document.documentElement.scrollWidth <= innerWidth"), name
    t.screenshot(path=out / (name + ".png"), animations="disabled")


for width in (320, 360, 1366):
    t = new("guest", width)
    go(t, "index")
    capture(t, f"home{width}")
    assert not t.locator("#home-gallery").is_visible()
    card = t.locator("#home-events .event-card").first
    assert not card.locator(".event-date, .event-fee").count()
    assert card.locator(".event-heading .event-status").inner_text() == "報名中"
    assert t.locator("#home-events .event-card").last.locator(".event-status").inner_text() == "尚未開放"
    lines = card.locator(".schedule-line")
    assert lines.count() == 2
    assert lines.evaluate_all("""rows => rows.every(row =>
        getComputedStyle(row).borderTopWidth === "0px" &&
        row.children[0].offsetLeft === row.children[1].offsetLeft &&
        row.children[0].offsetTop < row.children[1].offsetTop)""")
    print(width, "first event", card.bounding_box())
    assert card.bounding_box()["y"] < 812
    card.click()
    t.wait_for_url("**/" + detail)
    assert "NT$300" in t.inner_text("#article .event-fee")
    go(t, "index")
    t.click("#hero-primary")
    t.wait_for_url("**/login.html")
    t.wait_for_selector("#google-login")
    assert t.locator("#google-login > svg").is_visible()
    assert t.inner_text("#google-login > span").strip()
    go(t, "membership")
    capture(t, f"before{width}")
    system = t.locator("#membership-system").bounding_box()
    assert t.locator("#membership-status").bounding_box()["y"] >= system["y"] + system["height"]
    assert not t.locator("#membership-status .next-step").count()
    go(t,"event.html?audience=general")
    t.wait_for_selector("#event-upcoming .event-card")
    assert "聖誕薑餅屋" in t.inner_text("#event-upcoming")
    assert "交換禮物" not in t.inner_text("#event-upcoming")
    t.click("#event-upcoming .view-more")
    t.wait_for_url("**/event.html")
    assert "交換禮物" in t.inner_text("#event-upcoming")
    t.close()

t = new("guest", 390, "2026-12-29T12:00:00+08:00")
go(t, "index")
assert t.get_attribute("#hero-primary", "href") == "login.html"
assert t.locator("#home-events .empty").count() == 1
assert not t.locator("#home-events a").count()
for page in ("gallery", "recipe"):
    go(t, page)
    capture(t, "empty-" + page)
    assert not t.locator(".collection-note .empty-links a").count()
    if page == "recipe":
        assert t.locator("#recipe-grid .empty").count() == 1
        assert not t.locator("#recipe-grid .card").count()
        continue
    t.locator(".collection-note summary").click()
    assert t.locator(".collection-note .card").first.is_visible()
go(t, "index")
t.evaluate("""() => {
    Store.insert("albums", {date:"2026.12.22",title:"測試相簿",link:"https://example.org/album",photos:[]});
    PAGES.home();
}""")
assert t.locator("#home-gallery .card").count() == 1
assert "測試相簿" in t.inner_text("#home-gallery")
t.close()

t = new("general", 360)
go(t, detail)
t.locator(".session-pick").first.click()
t.click("#reg-submit")
t.wait_for_selector("#done-submit")
go(t, "profile")
capture(t, "my-hold")
assert "12/5" in t.inner_text(".resume-row")
t.click(".resume-row a")
t.wait_for_selector("#done-submit")
capture(t, "resume")
assert t.evaluate("document.activeElement.id") == "action-box"
print("resume last5", t.locator("#last5").bounding_box())
assert 0 < t.locator("#last5").bounding_box()["y"] < 750
t.reload()
assert t.evaluate("currentUser().registrations.filter(r=>r.status==='held').length") == 1
go(t, "profile")
t.clock.set_fixed_time(datetime.fromisoformat("2026-12-05T12:01:00+08:00"))
t.click(".resume-row a")
t.wait_for_selector("#reg-submit")
assert not t.locator("#done-submit").count() and "已逾期並自動取消" in t.inner_text("#action-box")
t.close()

t = new("general", 360, "2027-02-17T12:00:00+08:00")
go(t, "membership")
capture(t, "open")
assert "2/16(二) 12:00" in t.inner_text(".application-period")
assert "2/23(二) 23:59" in t.inner_text(".application-period")
assert "2/26(五)" in t.inner_text(".application-info:not(.application-profile)")
assert t.locator("#apply-form").is_hidden()
assert t.locator(".apply-status > .application-intro + .application-rules").is_visible()
assert t.locator(".application-intro .article-body").inner_text().strip()
assert not t.locator(".application-intro > h3").count()
card_style = """el => {
    const s = getComputedStyle(el);
    return [s.backgroundColor, s.border, s.borderLeft, s.padding, s.borderRadius, s.marginBottom];
}"""
assert t.locator(".application-intro").evaluate(card_style) == t.locator(".application-rules").evaluate(card_style)
t.locator(".application-intro").evaluate("el => el.scrollIntoView({block:'center',behavior:'instant'})")
capture(t, "application-intro")
assert not t.locator("#membership-system .membership-rules").count()
assert t.locator(".apply-status > .application-rules li:visible").count() == 6
button = t.get_by_role("button", name="立即申請", exact=True)
for width in [320, 390, 1366]:
    t.set_viewport_size(dict(width=width, height=960))
    card = t.locator(".apply-status").bounding_box()
    bounds = button.bounding_box()
    assert bounds["height"] >= 60 and bounds["width"] >= min(400, card["width"] - 40)
    assert abs(bounds["x"] + bounds["width"]/2 - card["x"] - card["width"]/2) < 1
button.click()
assert t.get_attribute("#apply-toggle", "aria-expanded") == "true"
assert t.evaluate("document.activeElement.id") == "apply-form"
assert not t.locator("#apply-form .membership-rules").count()
assert t.locator(".membership-rules li:visible").count() == 6
for width in [320, 360, 390, 430, 540, 541, 1366]:
    t.set_viewport_size(dict(width=width, height=960))
    assert t.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert t.locator(".application-info .application-period > span").count() == 2
    assert t.locator(".application-info .application-period").evaluate(
        "p => p.firstElementChild.offsetTop === p.lastElementChild.offsetTop && p.scrollWidth <= p.parentElement.clientWidth + 1"), width
    for info, count in zip(t.locator(".application-info").all(), [3, 4], strict=True):
        rows = info.evaluate("dl => Array.from(dl.children, row => row.getBoundingClientRect().toJSON())")
        assert len(rows) == count and all(a["bottom"] <= b["top"] for a,b in zip(rows,rows[1:])), rows
    capture(t, f"application{width}")
t.close()

t = new("staff", 360)
go(t, detail)
t.wait_for_selector("[data-pending-jump]")
t.evaluate("""() => {
  const c = findClass('gingerbread');
  for (const i of [0,1]) Store.insert('registrations', {
    classId:c.id, sessionId:c.sessions[i].id, status:'reviewing', kind:'general',
    fee:300, transferAt:'2026-12-04T11:0'+i, last5:'1234'+i,
    name:'測試'+i, sid:'B12345678'+i, dept:'測試系'
  });
}""")
t.reload()
t.click("[data-pending-jump]")
t.wait_for_selector("#pending-list")
capture(t, "reconcile")
rows = t.locator(".payment-summary")
assert rows.count() == 2
target = rows.filter(has_text="12341")
target.locator("button").click()
assert "11:01" in t.inner_text("#action-note")
t.click('.action-dialog [value="cancel"]')
assert rows.count() == 2
target.locator("button").click()
t.click(".action-dialog [data-accept]")
target.wait_for(state="detached")
assert rows.count() == 1 and "12340" in rows.first.inner_text()
assert t.evaluate("Store.all('registrations').some(r=>r.last5==='12341' && r.status==='confirmed')")
assert not errors, errors
b.close()
print("Journey checks passed")
