from ux_common import b, new, go, detail, errors

t = new("staff", 390)
go(t, detail)
assert not t.evaluate("Store.live")
original = t.evaluate('findClass("gingerbread")')
t.click("[data-copy-event]")
dates = t.locator(".schedule-slot [data-date]")
assert dates.count() == 2 and not dates.first.input_value()
t.get_by_role("button", name="建立新活動").click()
t.wait_for_selector(".field-hint")
assert t.inner_text(".field-hint")=="請選擇日期"
assert dates.first.evaluate("el=>el===document.activeElement && el.getAttribute('aria-invalid')==='true'")
dates.first.fill("2026-12-18")
assert not t.locator(".field-hint").count()
assert dates.last.input_value() == "2026-12-19"
dates.last.fill("2026-12-22")
dates.first.fill("2026-12-20")
assert dates.last.input_value() == "2026-12-22"
t.get_by_role("button", name="建立新活動").click()
t.wait_for_url("**/event-detail.html?id=c*")
copy = t.evaluate('findClass(new URLSearchParams(location.search).get("id"))')
assert copy["fee"] == original["fee"]
assert t.evaluate('findClass("gingerbread")') == original
assert t.evaluate('activeRegs().every(r=>r.classId!==new URLSearchParams(location.search).get("id"))')
for a, c in zip(original["sessions"], copy["sessions"], strict=True):
    assert a["id"] != c["id"]
    assert all(a[k] == c[k] for k in ("capacity", "place", "time"))

t.set_viewport_size(dict(width=320,height=710))
t.click("#staff-class [data-edit]")
t.click(".modal-box [data-delete]")
assert "無法復原" in t.inner_text(".action-dialog")
assert t.evaluate("document.querySelector('.action-dialog').scrollWidth<=document.querySelector('.action-dialog').clientWidth")
t.click(".action-dialog [value=cancel]")
assert t.locator(".modal-box").is_visible()
t.click(".modal-box [data-close]")
assert t.evaluate('findClass(new URLSearchParams(location.search).get("id")).title')==copy["title"]
sizes = t.evaluate("""async()=>{
 const c=document.createElement("canvas");
 c.width=2200;c.height=1300;
 const g=c.getContext("2d"), pixels=g.createImageData(c.width,c.height);
 for(let i=0;i<pixels.data.length;i+=4){
   pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=(i*17713 ^ (i*i>>>9))&255;
   pixels.data[i+3]=255;
 }
 g.putImageData(pixels,0,0);
 const blob=await new Promise(r=>c.toBlob(r));
 const {items:[pic]}=await Media.fromFiles([new File([blob],"a.png",{type:"image/png"})]);
 const thumb=await Media.thumbnail(pic);
 return [blob.size,pic.src.length*.75,thumb.length*.75,pic.w,pic.src.startsWith("data:image/webp")];
}""")
assert sizes[0]>sizes[1]>sizes[2]>0 and sizes[3]<=1920 and sizes[4],sizes
assert not errors,errors
print("Independent event copy, date overrides, compression and thumbnail passed",sizes)
b.close()
