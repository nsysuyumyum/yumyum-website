"""Exercise the production data adapter against local SDK and REST doubles."""
from ux_common import new, go, body, errors, b

for scope,count in [('unassigned',0),('content',1),('operations',0),('both',3)]:
 t=new('guest',bank=False)
 t.set_default_timeout(15000)
 t.add_init_script("""(() => {
   const scope='SCOPE',user={id:'test-user',role:'staff',name:'測試幹部'};
   const session={user,access_token:'test',expires_at:9999999999};
   localStorage.setItem('ym-media-moved-v1','1');
   window.supabase={createClient:()=>({
     auth:{getSession:async()=>({data:{session}}),
       onAuthStateChange(fn){window.onSession=fn},
       async signOut(){window.onSession("SIGNED_OUT",null);return {error:null}}},
     storage:{from:()=>({
       getPublicUrl:path=>({data:{publicUrl:"https://example.org/"+path}}),
       remove:async paths=>{window.removed=paths;return {data:paths}}
     })},
     rpc:async(name,args)=>{
       if(name==="club_unused_media"){
         const names=window.scanned?["a.webp"]:["a.webp","b.webp"];
         window.scanned=true;
         return {data:names.map(path=>({path,bytes:123,uploaded:"2026-01-01"}))};
       }
       if(name!=='club_content'||args.p_section!=='brand'||args.p_expected!==4)throw Error('wrong RPC');
       sessionStorage.setItem('saved',JSON.stringify(args.p_body));
       return {data:{ok:true,entry:{revision:5,body:args.p_body}}};
     }
   })};
   window.fetch=async url=>{
     const key=String(url).split('/rest/v1/')[1].split('?')[0];
     if(key==="registrations") window.registrationQuery=String(url).split("?")[1];
     const payload={
       classes:[{id:'mock-event',type:'class',title:'測試活動',member_open:'2026-12-01T12:00:00+08:00'}],
       sessions:[{id:'mock-slot',class_id:'mock-event',date:'2026-12-08',capacity:10}],
       registrations:[{id:'hold',class_id:'mock-event',session_id:'mock-slot',user_id:'test-user',status:'held',created_at:new Date().toISOString()}],
       'rpc/staff_scope':scope,
       'rpc/club_staff_directory':location.search.includes("club=yes") ? {"test-user":"both",other:"operations"} : null,
       'rpc/server_now':new Date().toISOString(),
       profiles:[user,{id:"other",role:"staff",name:"幹部乙",email:"other@example.org",staff_title:"總務"}],
       news:[{id:"notice1",date:"2026-12-04",title:"活動公告",type:"event"}],settings:[
       {key:'cms_brand',value:{revision:4,body:{name:'TEST'}}}
     ]};
     return {ok:true,json:async()=>Object.hasOwn(payload,key)?payload[key]:[]};
   };
 })()""".replace('SCOPE',scope))
 if scope=='unassigned':
  go(t,'index.html?live=1&code=mock')
  t.wait_for_function('window.registrationQuery && document.querySelector("#hero-primary").hash === "#action-box"')
  query=t.evaluate("window.registrationQuery")
  assert "user_id=eq.test-user" in query and "status=eq.held" in query and "select=*" not in query
  assert t.get_attribute("#hero-primary","href")=="event-detail.html?id=mock-event#action-box"
 go(t,'content.html?live=1&code=mock')
 t.wait_for_function('Store.live && document.querySelector("#cms").textContent.length>0')
 assert t.locator('[data-section]').count()==count,(scope,body(t))
 assert t.locator('header .logo-text strong').inner_text()!='TEST'
 if scope=='content':
  t.fill('[name=email]','club@example.org')
  t.click('#cms-preview')
  t.click('#cms-publish')
  t.get_by_text('已發布',exact=False).wait_for()
  assert t.evaluate('JSON.parse(sessionStorage.saved).email')=='club@example.org'
  assert t.get_attribute('[data-contact]','href')=='mailto:club@example.org'
 assert not t.locator("#cms-history,.media-cleanup,[data-scan],[data-clean]").count()
 if scope=="both":
  t.on("dialog",lambda dialog: dialog.accept())
  go(t,'news.html?live=1&code=mock')
  t.wait_for_selector('#news-list .badge.event')
  assert t.inner_text('#news-list .badge.event')=='活動'
  for club in ('no','yes'):
   go(t,'members.html?live=1&code=mock&club='+club)
   t.wait_for_selector("#members table")
   assert "other@example.org" in t.inner_text("#members") and "總務" in t.inner_text("#members")
   assert not t.locator('#members [data-k=email],#members [data-k=staffTitle]').count()
   assert t.locator('[data-job]').count()==int(club=="yes")
   if club=="yes":
    t.click('[data-job=other]')
    assert t.input_value('.modal-box [name=title]')=="總務"
    t.click('.modal-box [data-close]')
  go(t,'profile.html?live=1&code=mock')
  t.wait_for_selector('#logout')
  before=t.evaluate("history.length")
  t.click('#logout')
  t.wait_for_url('**/index.html')
  assert t.evaluate("history.length")==before
 t.close()
assert not errors, errors
print('Production adapter with mocked services: four scope cases and versioned RPC passed')
b.close()
