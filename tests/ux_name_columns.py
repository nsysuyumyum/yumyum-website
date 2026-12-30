"""Local preview only. Check actual horizontal scrolling and same-day cutoff."""
from ux_common import b, new, go, detail, errors

def check(page, table, pinned=True):
    grid = page.locator(f'table[data-table="{table}"]')
    grid.wait_for(state="attached")
    for width in [360, 1366]:
        page.set_viewport_size({"width":width,"height":800})
        result=grid.evaluate("""table=>{
          const frame=table.parentElement, row=table.tBodies[0].rows[0];
          frame.scrollLeft=0;
          const positions=()=>Array.from(row.cells,c=>c.getBoundingClientRect().left);
          const before=positions();
          frame.scrollLeft=150;
          const dx=frame.scrollLeft;
          const pinned=Array.from(row.cells,c=>getComputedStyle(c).position==="sticky");
          const heading=table.tHead.rows[0].cells[0].textContent.trim();
          return {dx,heading,pinned,delta:positions().map((x,i)=>before[i]-x)}
        }""")
        assert result['pinned'][0]==pinned and not any(result['pinned'][1:]),(table,result)
        assert (result['heading']=='姓名')==pinned,(table,result)
        if width==360 and pinned:
            assert result['dx']>0 and abs(result['delta'][0])<1 and abs(result['delta'][1]-result['dx'])<1,(table,result)
    print(table,'OK')

t=new('staff',360)
go(t,'members')
check(t,'users')
go(t,detail)
t.evaluate("""()=>{Store.insert('registrations',{classId:'gingerbread',sessionId:'g1',name:'測試姓名',status:'confirmed',sid:'B111111111',kind:'reserved'});Store.save()}""")
t.reload()
check(t,'registrations')
check(t,'sessions',False)
assert not t.locator('[data-run-lottery]').count()
t=new('general',360)
go(t,detail)
t.evaluate("""()=>{const c=findClass('gingerbread');
 // At noon: one ended, one at the paid cutoff, one still bookable.
 c.sessions.push({...c.sessions[1],id:'g3'});
 c.sessions.forEach((s,i)=>{s.date=today();s.time=['10:00–12:00','15:00–16:00','15:01–16:01'][i]});
 Store.save()}""")
t.reload()
assert t.locator('[data-pick="g1"]').count()==0
assert t.locator('[data-pick="g2"]').count()==0
assert t.locator('[data-pick="g3"]').count()==1
assert t.evaluate("async()=> (await Api.register('g2',newRequestId())).code")=='payment_closed'
assert t.evaluate("async()=> (await Api.register('g1',newRequestId())).code")=='session_over'
assert not errors,errors
b.close()
print('Same-day cutoff OK')
