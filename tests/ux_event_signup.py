"""Local preview regression checks for event entry and editor navigation."""
from ux_common import new, go, detail, b, errors

t = new("guest", 360)
go(t, "event")
for width in (320, 390, 1366):
    t.set_viewport_size({"width": width, "height": 740})
    assert t.evaluate("""() => {
        const rect = e => e.getBoundingClientRect();
        const card = document.querySelector('.event-heading');
        const badge = card.querySelector('.event-status');
        const title = card.querySelector('h3');
        title.textContent = '短';
        const before = rect(badge);
        title.textContent = '很長的活動標題'.repeat(12);
        return [...document.querySelectorAll('.section-head')].every(h =>
            rect(h.querySelector('.en')).left === rect(h.nextElementSibling).left)
            && rect(title).right <= rect(badge).left && before.y === rect(badge).y
            && before.x === rect(badge).x && document.documentElement.scrollWidth <= innerWidth;
    }"""), width
t.set_viewport_size({"width": 360, "height": 640})
go(t, detail)
assert t.locator("#signup-shortcut").text_content() == "立即報名"
assert t.locator("#signup-shortcut").evaluate("e=>parseFloat(getComputedStyle(e).borderRadius)>=24")
assert t.locator('#action-box a[href^="login"]').inner_text() == "立即報名"
t = new("general", 360)
go(t, detail)
assert t.evaluate("""async () => {
    const c = findClass('gingerbread');
    c.membersOnly = true;
    c.sessions[0].capacity = 0;
    Store.insert("waitlist", {classId:c.id, sessionId:"g1", userId:currentUserId(), status:"waiting"});
    return (await Api.register("g2",newRequestId())).code;
}""") == "already_waiting"
t = new("member", 360)
go(t, detail)
assert t.locator("#reg-submit").inner_text() == "立即報名"
t.locator('[data-pick="g1"]').click()
t.click("#reg-submit")
t.wait_for_selector("#done-submit")
assert t.evaluate("async()=> (await Api.register('g2',newRequestId())).code") == "already_registered"
assert t.locator(".article-head .event-status").inner_text() != "已報名"
t.click("#done-submit")
t.wait_for_selector(".article-head .event-status.open")
assert t.locator(".article-head .event-status").inner_text() == "已報名"
for page in ("event", "index"):
    go(t, page)
    assert t.locator('.event-card[href*="gingerbread"] .event-status.open').inner_text() == "已報名"
t = new("staff", 1366)
go(t, "news")
dialogs = []
def handle(dialog):
    dialogs.append(dialog.type)
    dialog.accept()
t.on("dialog", handle)
t.click("[data-new]")
t.fill('.modal [name="title"]', "測試公告")
assert t.locator('.modal form[data-dirty]').count()
t.click('.modal button[type="submit"]')
t.wait_for_url("**/news-detail.html?**")
assert not dialogs, dialogs
assert not errors, errors
b.close()
print("Event and editor checks passed")
