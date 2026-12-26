const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const script = fs.readFileSync("supabase/ClubMail.gs","utf8");
const base = {to:"demo@example.org",title:"<蛋糕>",classId:"a&b",fee:200,deadline:"2027/01/01 12:00"};
const {renderMail} = vm.runInNewContext(script+"\n;({renderMail})");

test("手動執行 worker 和 checkSetup 都只檢查連線",()=>{
  const calls=[];
  const ctx={
    PropertiesService:{getScriptProperties:()=>({getProperty:()=>"test"})},
    MailApp:{getRemainingDailyQuota:()=>90},
    UrlFetchApp:{fetch:(_,opts)=>{
      calls.push(JSON.parse(opts.payload));
      return {getResponseCode:()=>200,getContentText:()=>'{"ok":true}'};
    }}
  };
  vm.runInNewContext(script,ctx);
  ctx.worker();
  ctx.checkSetup();
  assert.deepEqual(calls,Array(2).fill({p_key:"test",p_action:"check",p_id:null,p_results:false}));
});

test("保留與遞補提供繳費資訊，免繳費與已確認不催款",()=>{
  for (const kind of ["held","promoted"]) {
    const msg=renderMail({...base,kind});
    assert.match(msg.body,/NT\$200/);
    assert.ok(msg.body.includes(base.deadline));
    assert.match(msg.htmlBody,/&lt;蛋糕&gt;/);
    assert.match(msg.htmlBody,/id=a%26b/);
    assert.match(renderMail({...base,kind,fee:0}).body,/免繳費/);
  }
  assert.doesNotMatch(renderMail({...base,kind:"confirmed"}).body,/截止時間|應繳/);
  assert.throws(()=>renderMail({...base,to:"a@example.org,b@example.org"}));
});

test("同一單堂社員結果依初選與定案顯示不同資格",()=>{
  const job={...base,semester:"春季",result:"single"};
  assert.match(renderMail({...job,kind:"published"}).body,/候補中/);
  assert.match(renderMail({...job,kind:"finalized"}).body,/單堂社員/);
});

test("配額保留，寄出結果不明時不重寄",()=>{
  for(const fail of [false,true]){
    const calls=[];
    const ctx={LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},
      MailApp:{getRemainingDailyQuota:()=>20,sendEmail(){if(fail) throw Error();}}};
    vm.runInNewContext(script,ctx);
    ctx.worker=(action,id,results)=>{
      calls.push(action);
      if(action==="claim") assert.equal(results,false);
      if(calls.length===1) return {...base,kind:"held",id:"job"};
    };
    if(fail) assert.throws(()=>ctx.sendClubMail(),/結果不明/);
    else ctx.sendClubMail();
    assert.deepEqual(calls,fail?["claim","uncertain"]:["claim","sent","claim"]);
  }
});
