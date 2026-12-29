"""Local preview only. Exercise a real clock rollover and repeated page updates."""
from ux_common import new, go, detail, errors, b, datetime

t = new("general", 390)
go(t, "index")
assert t.locator(".section-title .en").all_text_contents() == ["EVENT", "NEWS", "GALLERY"]
assert not t.locator('script[src*="staff"]').count()
assert not t.locator('script[src*="registration.js"]').count()
go(t, "news")
t.evaluate("PAGES.news(); PAGES.news(); PAGES.news()")
button = t.locator(".filter-btn").last
button.click()
assert button.get_attribute("aria-pressed") == "true"
t.evaluate("PAGES.news()")
assert button.get_attribute("aria-pressed") == "true"
button.click()
assert button.get_attribute("aria-pressed") == "false"
go(t, detail)
# Date-only opening times mean midnight in Taiwan. Keep other times unchanged.
for target, expected in [("2026-12-31", "00:00"), ("2026-12-31T18:35", "18:35")]:
    t.evaluate("""at => {
      const c = findClass(getParam("id"));
      c.publicOpen = at;
      PAGES["event-detail"]();
    }""", target)
    assert f"報名時間是 12/31（四） {expected} 起。" in t.inner_text("#action-box")
    assert t.get_attribute("#action-box .countdown", "data-target") == target
t.reload()
t.locator("#signup-shortcut").click()
t.locator("#signup-shortcut").wait_for(state="hidden")
assert t.evaluate("document.activeElement.id") == "action-box"
t.clock.set_fixed_time(datetime.fromisoformat("2026-12-04T23:59:59+08:00"))
assert t.evaluate("today()") == "2026-12-04"
assert t.evaluate("serverOffset=1000; NOW()") == "2026-12-05T00:00:00"
t.evaluate("serverOffset=0")
t.clock.set_fixed_time(datetime.fromisoformat("2026-12-05T00:00:01+08:00"))
assert t.evaluate("today()") == "2026-12-05"
t.locator(".session-pick").last.click()
assert t.evaluate("""async () => {
  const c = findClass(getParam("id"));
  const selected = document.querySelector("#reg-form :checked").value;
  const timers = new Set();
  const set = window.setTimeout, clear = window.clearTimeout;
  stopSeatPolling();
  window.setTimeout = (fn, ms) => {
    if (ms < 15000 || ms > 25000) return set(fn, ms);
    timers.add(fn);
    return fn;
  };
  window.clearTimeout = id => { if (!timers.delete(id)) clear(id); };
  Api.seatCounts = async () => {
    c.sessions[0].capacity = 0;
    return c.sessions.map(s => ({session_id:s.id, capacity:s.capacity, taken:taken(s)}));
  };
  startSeatPolling(c);
  const [tick] = timers;
  timers.delete(tick);
  await tick();
  const result = [timers.size, !!document.querySelector("#wait-form"),
    document.querySelector("#reg-form :checked")?.value === selected];
  stopSeatPolling();
  window.setTimeout = set;
  window.clearTimeout = clear;
  return result;
}""") == [1, True, True]
go(t, detail)
t.locator(".session-pick").first.click()
t.click("#reg-submit")
t.wait_for_selector("#done-submit")
assert t.locator(".signup-steps [aria-current]").inner_text().startswith("2")
t.fill("#friends", "同伴甲")
t.evaluate("refreshSeats(findClass(getParam('id')))")
assert t.input_value("#friends") == "同伴甲"
go(t, "index")
assert t.inner_text("#hero-primary") == "My Profile"
t.click("#hero-primary")
t.wait_for_url("**/profile.html")
t.locator(f'.session-row[href="{detail}"]').click()
t.once("dialog", lambda dialog: dialog.accept())
t.click("#cancel-hold")
t.click(".action-dialog [data-accept]")
t.wait_for_selector("#reg-submit")
assert not t.locator("#done-submit").count()
assert t.locator(".signup-steps [aria-current]").inner_text().startswith("1")
profile = new("member", 390)
go(profile, "profile")
for width in [320, 390, 401, 768, 781, 1024, 1366]:
    profile.set_viewport_size(dict(width=width, height=820))
    date = profile.locator(".session-date").first
    assert date.locator('> span > svg[aria-hidden="true"]').count() == 3
    assert date.inner_text().splitlines() == ["12/1（二）", "17:30–20:30", "CM1037"]
    assert date.evaluate("el => Math.round(el.offsetHeight / parseFloat(getComputedStyle(el).lineHeight))") == 3
    assert profile.evaluate("document.documentElement.scrollWidth <= innerWidth")
assert not errors, errors
b.close()
print("Filters, midnight, polling and selection passed")
