from ux_common import b, new, go, detail, errors, datetime

def page(role, url, date='2026-12-04T12:00:00+08:00'):
    t = new(role,390,date)
    go(t,url)
    assert not t.evaluate('Store.live')
    return t

t = page('staff','membership','2027-02-24T12:00:00+08:00')
sid = t.evaluate("""()=>{const u=Store.get('users','u-general');
Store.insert('applications',{roundId:currentRound().id,userId:u.id,sid:u.sid,name:u.name,email:u.email,createdAt:new Date().toISOString(),answers:[]});
const w=Store.get('users','u-member');
if (!Store.all('applications').some(a=>a.roundId===currentRound().id && a.userId===w.id))
 Store.insert('applications',{roundId:currentRound().id,userId:w.id,sid:w.sid,name:w.name,email:w.email,createdAt:new Date().toISOString(),answers:[]});
return u.sid}""")
t.reload()
# Use the same integrity-pinned SheetJS build as the application.
import os, hashlib, base64, urllib.request
from pathlib import Path
url=t.evaluate("XLSX_SRC")
library=Path(os.environ["UX_XLSX"]).read_bytes() if os.getenv("UX_XLSX") else urllib.request.urlopen(url,timeout=25).read()
digest="sha384-"+base64.b64encode(hashlib.sha384(library).digest()).decode()
assert digest in t.locator('meta[http-equiv="Content-Security-Policy"]').get_attribute('content')
t.route(url,lambda r:r.fulfill(body=library,content_type='application/javascript',headers={"Access-Control-Allow-Origin":"*"}))
assert not t.locator('textarea#dec-member').count()
t.click('[data-publish]')
assert '不能公布' in t.inner_text('#publish-msg')
with t.expect_download() as download:
    t.locator('[data-export=apps]').evaluate('e=>e.click()')
exported=download.value.path().read_bytes()
assert exported.startswith(b'PK')
def workbook(mode):
    return base64.b64decode(t.evaluate("""([data,mode])=>{
      const wb=XLSX.read(data,{type:"base64"});
      const sheet=wb.Sheets[wb.SheetNames[0]];
      const rows=XLSX.utils.sheet_to_json(sheet,{header:1,defval:""});
      const record=rows.find(row=>row[2]===Store.get("users","u-general").sid);
      if (rows[0].includes("手機")) throw Error("unexpected phone");
      if(rows[0][0]!=="姓名") throw Error("name must be first");
      const sample=[rows[0],record];
      const other=rows.find(row=>row[2]===Store.get("users","u-member").sid);
      record[record.length-1]="";
      if(mode==="unknown") record[2]="Z987654321";
      if(mode==="header") rows[0][2]="姓名";
      if(mode==="missing") record[2]="";
      if(mode==="empty") sample.pop();
      if(mode==="duplicate") sample.push(record);
      if(mode==="single") sample.splice(0,2,["學號"],[record[2].toLowerCase()]);
      if(mode==="bare") sample.splice(0,2,[record[2]],[other[2]]);
      if(mode==="legacy") sample.splice(0,2,["申請時間","姓名","學號","匯入的結果"],
        [record[1],record[0],record[2],"學期社員"],[other[1],other[0],other[2],"候補"]);
      if(mode==="conflict") sample.splice(0,2,["學號","結果"],[record[2],"中選"],[record[2],"候補"]);
      if(mode==="typo") sample.splice(0,2,["學號","結果"],[record[2],"中選"],[other[2],"後補"]);
      if(mode==="ranked") sample.splice(0,2,["學號","申請狀態"],[other[2],"候補第 3 位"],[record[2],"中選"]);
      wb.Sheets[wb.SheetNames[0]]=XLSX.utils.aoa_to_sheet(sample);
      return XLSX.write(wb,{type:"base64",bookType:"xlsx"});
    }""",[base64.b64encode(exported).decode(),mode]))
def upload(mode, rejected=False):
    t.set_input_files('[data-winner-file]',{"name":"selection.xlsx","mimeType":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","buffer":workbook(mode)})
    if rejected:
        t.wait_for_selector('[data-import-winners]:enabled')
    else:
        t.wait_for_selector('.action-dialog [data-accept]')
for mode in ['header','unknown','missing','empty']:
    upload(mode, rejected=True)
    assert '原名單未變更' in t.inner_text('[data-import-msg]')
for mode,n in [('blank',1),('bare',2),('legacy',1)]:
    upload(mode)
    assert f'中選 {n} 人' in t.inner_text('.action-dialog')
    t.click('.action-dialog [value=cancel]')
    t.wait_for_selector('[data-import-winners]:enabled')
upload('duplicate')
assert '合併 1' in t.inner_text('.action-dialog')
t.click('.action-dialog [data-accept]')
t.wait_for_selector('#dec-member summary')
assert sid in t.text_content('#dec-member')
upload("single")
assert "中選 1 人" in t.inner_text(".action-dialog")
t.click('.action-dialog [data-accept]')
assert sid in t.text_content('#dec-member')
assert t.locator('#dec-member tbody tr').count()==1
assert t.locator('#dec-member th').first.text_content().strip()=='姓名'
assert t.locator('[data-table="applications"] th').first.text_content().strip()=='姓名'
t.set_input_files('[data-waiting-file]',{"name":"waiting.xlsx","mimeType":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","buffer":workbook("ranked")})
t.wait_for_selector('.action-dialog [data-accept]')
assert "候補 1 人" in t.inner_text(".action-dialog")
t.click('.action-dialog [data-accept]')
t.click('.rank-table summary')
t.wait_for_selector('.rank-table tbody tr')
rank=t.evaluate('Store.get("users","u-member").sid')
assert rank in t.inner_text('.rank-table')
assert not t.locator('.rank-table :is(button,select)').count()
for mode in ['conflict','typo','bare']:
    upload(mode, rejected=True)
    assert '原名單未變更' in t.inner_text('[data-import-msg]')
    assert rank in t.inner_text('.rank-table')
    assert sid in t.text_content('#dec-member tbody')
assert t.evaluate("Store.all('decisions').some(d=>d.roundId===currentRound().id && d.decision==='member')")
assert not t.locator('[data-save-decisions],[data-discard-draft]').count()
t.reload()
assert sid in t.text_content('#dec-member') and not t.evaluate('currentRound().published')
t.click('.rank-table summary')
assert rank in t.inner_text('.rank-table')
t.click('[data-publish]')
assert not t.evaluate('currentRound().published')
t.click(".action-dialog [data-accept]")
t.wait_for_selector('[data-publish]',state='detached')
assert t.evaluate('currentRound().published')
print('Excel export/import, invalid rows, duplicates, draft and confirmation OK')

t=page('staff','membership')
t.locator('[data-edit-round]').first.evaluate('e=>e.click()')
for k,v in [('openAt','2027-02-18T12:00'),('closeAt','2027-02-17T12:00')]:
    t.fill('.round-editor [name='+k+']',v)
t.click('.round-editor [type=submit]')
assert t.locator('.round-editor').count() and t.evaluate('currentRound().openAt < currentRound().closeAt')
t.click('.round-editor .staff-panel-head [data-close]')
assert t.locator('.action-dialog [autofocus]').evaluate('e=>document.activeElement===e')
t.keyboard.press("Escape")
t.wait_for_selector(".action-dialog",state="detached")
assert t.locator('.round-editor').count()
print('date ordering and discard prompt OK')

t=page('guest','login')
t.click('#google-login')
t.fill('#o-name','   ')
t.fill('#o-dept','　')
t.fill('#o-sid','b123456789')
t.click('#onboard-form button')
assert t.input_value('#o-name')==''
t.fill('#o-name','測試')
t.click('#onboard-form button')
assert t.input_value('#o-dept')==''
t.fill('#o-dept','測試系')
t.click('#onboard-form button')
t.wait_for_url('**/profile.html')
print('whitespace OK')

t=page('staff',detail)
t.evaluate("()=>{findClass('gingerbread').sessions[0].capacity=2;Store.save()}")
t.reload()
def insert(name,sid=''):
    t.locator('#reserved-name').evaluate("e=>{for(let d=e.closest('details');d;d=d.parentElement.closest('details'))d.open=true}")
    t.fill('#reserved-name',name)
    t.fill('#reserved-sid',sid)
    t.click('#add-reserved button')
    t.wait_for_timeout(100)

count="Store.all('registrations').filter(x=>x.sessionId==='g1'&&x.kind==='reserved').length"
insert('測試','b123456789')
insert('其他','B123456789')
assert t.evaluate(count)==1
insert('測試')
assert '同名' in t.inner_text('.action-dialog')
t.click('.action-dialog [value=cancel]')
assert t.evaluate(count)==1
insert('第二')
insert('第三')
assert t.evaluate(count)==2
print('duplicate SID, same name, full OK')

t=page('general',detail,'2026-12-04T23:59:55+08:00')
t.locator('.session-pick').first.click()
t.click('#reg-submit')
t.wait_for_selector('#done-submit')
t.clock.set_fixed_time(datetime.fromisoformat('2026-12-05T00:01:00+08:00'))
t.fill('#last5','００００７')
for day,h,m in [('04','23','58'),('05','00','02'),('05','00','00')]:
    t.focus('#reg-transfer-date')
    t.fill('#reg-transfer-date','2026-12-'+day)
    t.fill('[name=transferHour]',h)
    t.fill('[name=transferMinute]',m)
    if m=='00':
        t.evaluate("()=>{window.realComplete=Api.complete;Api.complete=async()=>{throw Error('offline')}}")
    t.click('#done-submit')
    if m!='00':
        assert t.inner_text('#done-msg')
t.wait_for_selector('#done-submit:enabled')
assert t.input_value('#last5')=='00007' and t.input_value('#reg-transfer-date')=='2026-12-05'
t.evaluate("Api.complete=window.realComplete")
t.click('#done-submit')
t.wait_for_selector('#done-submit',state='detached')
assert t.evaluate("Store.all('registrations').some(x=>x.last5==='00007'&&x.status==='reviewing')")
print('midnight, early, future, offline retry OK')
assert not errors,errors
b.close()
