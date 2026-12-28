from ux_common import b, new, go, detail, errors

t = new("staff",1152)
go(t,"event")
assert not t.evaluate("Store.live")
t.click("[data-event-term]")
assert t.locator("[data-event-term]").evaluate("el=>el.matches(':open')")
t.keyboard.press("Escape")
go(t,detail)
t.set_viewport_size(dict(width=390,height=720))
table=t.locator(".scroll").first
assert table.evaluate("el=>{el.scrollLeft=100;return el.scrollLeft>0}")
t.set_viewport_size(dict(width=1152,height=720))
delete_button=t.locator("[data-del]").first
delete_button.scroll_into_view_if_needed()
delete_button.hover()
t.wait_for_selector(".club-tip:popover-open")
t.keyboard.press("Escape")
assert not t.locator(".club-tip").count()
t.click("[data-copy-event]")
dates=t.locator(".schedule-slot [data-date]")
assert t.locator(".modal-box").evaluate("""el=>{
  el.scrollTop=100;
  const scrolled=el.scrollTop>0;
  el.scrollTop=0;
  return scrolled && getComputedStyle(el).scrollbarColor===getComputedStyle(document.querySelector('.scroll')).scrollbarColor
}""")
dates.first.click()
panel=t.locator(".date-panel[open]")
assert panel.is_visible()
t.click("[data-next]")
assert t.locator("[data-year]").input_value()=="2027"
assert t.locator("[data-month]").input_value()=="01"
t.keyboard.press("ArrowLeft")
t.click("[data-apply]")
assert dates.first.input_value()=="2027-01-03"
assert dates.last.input_value()=="2027-01-04"
dates.first.press("Alt+ArrowDown")
t.select_option("[data-year]","2028")
t.select_option("[data-month]","02")
t.click('[data-day="2028-02-29"]')
t.keyboard.press("Escape")
assert dates.first.input_value()=="2027-01-03"
t.locator("[data-start]").first.click()
assert panel.is_visible() and not panel.locator(".month-days").count()
t.select_option("[data-hour]","16")
t.select_option("[data-minute]","05")
t.click("[data-apply]")
assert t.locator("[data-start]").first.input_value()=="16:05"
t.click("[name=memberOpen]")
t.click("[data-current]")
t.select_option("[data-hour]","09")
t.select_option("[data-minute]","07")
t.click("[data-apply]")
assert t.input_value("[name=memberOpen]")=="2026-12-04T09:07"
t.click("[name=memberOpen]")
t.click("[data-clear]")
assert not t.input_value("[name=memberOpen]")
t.set_viewport_size(dict(width=390,height=780))
dates.first.click()
assert not panel.count()
assert t.evaluate("document.documentElement.scrollWidth<=innerWidth")
t.close()

t=new("general",1024)
go(t,detail)
t.locator(".session-pick").first.click()
t.click("#reg-submit")
t.click("#reg-transfer-date")
assert t.locator(".month-days button:enabled").count()==1
assert t.locator("[data-prev]").is_disabled() and t.locator("[data-next]").is_disabled()
t.keyboard.press("ArrowRight")
t.click("[data-apply]")
assert t.input_value("#reg-transfer-date")=="2026-12-04"
assert not errors,errors
print("Calendar, leap year, keyboard, cancellation, date/time, mobile and payment bounds passed")
b.close()
