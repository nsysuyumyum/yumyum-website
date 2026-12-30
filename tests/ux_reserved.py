"""Local preview. Verify registration sources, account matching and editable fees."""
from ux_common import new,go,detail,errors,b
t=new('staff',390)
go(t,detail)
def open_reserved():
    t.locator('#reserved-name').evaluate("e=>{for(let d=e.closest('details');d;d=d.parentElement.closest('details'))d.open=true}")
open_reserved()
t.fill('#reserved-name','手填')
t.fill('#reserved-sid','b124000001')
for k in ['name','email','dept']:
    field=t.locator('#reserved-'+k)
    assert not field.is_editable() and field.input_value()==t.evaluate("Store.get('users','u-general')."+k)
t.fill('#reserved-sid','')
assert t.input_value('#reserved-name')=='手填'
t.fill('#reserved-sid','B124000001')
t.click('#add-reserved button')
table=t.locator('table[data-table=registrations]')
locked='[data-k=name],[data-k=sid],[data-k=dept],[data-k=email],[data-k=kind]'
row=table.locator('tr').filter(has_text='B124000001')
row.wait_for()
assert row.locator(locked).count()==0
for price in ['150','200','0','100']:
    field=row.locator('[data-k=fee]')
    field.fill(price)
    field.press('Tab')
    t.reload()
    assert row.locator('[data-k=fee]').input_value()==price
open_reserved()
t.fill('#reserved-name','新內定')
t.click('#add-reserved button')
sid=table.locator('[data-k=sid]')
sid.fill('B124000004')
sid.press('Tab')
assert table.locator(locked).count()==0
t.evaluate("""()=>{Store.insert('registrations',{classId:'gingerbread',sessionId:'g1',name:'一般報名',sid:'B111111111',kind:'guest',status:'held',fee:200,createdAt:new Date().toISOString()});Store.save()}""")
t.reload()
normal=table.locator('tr').filter(has_text='B111111111')
normal.wait_for()
assert not normal.locator(locked+',[data-k=fee]').count()
for role in ['general','single']:
    t.evaluate('role=>setRoleKey(role)',role)
    go(t,'profile')
    assert t.locator('a.session-row[href$="id=gingerbread"]').count()==1
assert not errors,errors
print('roster and profile OK')
b.close()
