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
     rpc:async(name,args)=>{
       if(name!=='club_content'||args.p_section!=='brand'||args.p_expected!==4)throw Error('wrong RPC');
       sessionStorage.setItem('saved',JSON.stringify(args.p_body));
       return {data:{ok:true,entry:{revision:5,body:args.p_body}}};
     }
   })};
   window.fetch=async url=>{
     const key=String(url).split('/rest/v1/')[1].split('?')[0];
     const payload={'rpc/staff_scope':scope,profiles:[user],settings:[
       {key:'cms_brand',value:{revision:4,body:{name:'TEST'}}}
     ]};
     return {ok:true,json:async()=>payload[key]||[]};
   };
 })()""".replace('SCOPE',scope))
 go(t,'content.html?live=1&code=mock')
 t.wait_for_function('Store.live && document.querySelector("#cms").textContent.length>0')
 assert t.locator('[data-section]').count()==count,(scope,body(t))
 assert t.locator('header .logo-text strong').inner_text()!='TEST'
 if scope=='content':
  t.fill('[name=email]','club@example.org')
  t.click('#cms-preview')
  t.click('#cms-publish')
  t.get_by_text('已發布版本 5',exact=False).wait_for()
  assert t.evaluate('JSON.parse(sessionStorage.saved).email')=='club@example.org'
  assert t.get_attribute('[data-contact]','href')=='mailto:club@example.org'
 if scope=="both":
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
