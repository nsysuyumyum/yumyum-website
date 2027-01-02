"""Use local session doubles, without connecting to Google or Supabase."""
from ux_common import new, go, errors, b

t = new("guest", 390)
t.add_init_script("""(() => {
  const user={id:"login-test",email:"demo@example.org",role:"general"};
  const session={user,access_token:"test",expires_at:9999999999};
  window.supabase={createClient:()=>({auth:{
    getSession:async()=>{
      if(location.search.includes("code=")) history.replaceState(null,"","login?live=1");
      return {data:{session}};
    },
    onAuthStateChange(){},
    signInWithOAuth:async request=>{window.oauthRequest=request;return {error:null}}
  }})};
  window.fetch=async url=>{
    const key=String(url).split("/rest/v1/")[1].split("?")[0];
    const payload={"rpc/staff_scope":"none",profiles:sessionStorage.registered?[user]:[]};
    return new Response(JSON.stringify(payload[key]||[]),{status:200});
  };
})()""")
go(t,"login?live=1&code=first")
t.wait_for_selector("#profile-step")
assert t.input_value("#o-email")=="demo@example.org"
go(t,"index")
go(t,"login?live=1&next=membership")
t.wait_for_function("Store.live && Backend.auth.profileMissing")
assert t.is_visible("#google-login") and t.is_hidden("#profile-step")
t.click("#google-login")
t.wait_for_function("window.oauthRequest")
assert t.evaluate("oauthRequest.provider === 'google' && oauthRequest.options.redirectTo === location.origin + '/login'")
go(t,"login?live=1&code=second")
t.wait_for_selector("#profile-step")
t.evaluate("sessionStorage.registered='yes'")
go(t,"login?live=1&next=membership")
t.wait_for_url("**/membership")
assert not errors, errors
b.close()
