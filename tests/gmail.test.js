const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const script = fs.readFileSync("supabase/ClubMail.gs","utf8");
const base = {to:"demo@example.org",title:"<蛋糕>",classId:"a&b",fee:200,deadline:"2027/01/01 12:00"};
const {renderMail} = vm.runInNewContext(script+"\n;({renderMail})");

test("正式信和後台預覽的按鈕與純文字皆使用主站短網址",()=>{
  const preview = vm.runInNewContext(fs.readFileSync("js/mail-preview.js","utf8")+"\n;renderSampleMail", {
    renderRich: () => null,
  });
  for (const kind of ["held","promoted","confirmed","eventExpired","memberExpired","published","finalized"]) {
    const path = ["memberExpired","published","finalized"].includes(kind) ? "membership" : "event-detail?id=a%26b";
    const url = "https://nsysuyumyum.github.io/" + path;
    for (const render of [renderMail,preview]) {
      const mail = render({...base,kind,result:kind==="finalized"?"single":"member"});
      assert.ok(mail.body.split("\n").includes(url),kind);
      assert.ok(mail.htmlBody.includes('href="'+url+'"'),kind);
    }
  }
});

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
  const job={...base,semester:"春季",result:"single",due:"2027-01-10"};
  const initial=renderMail({...job,kind:"published"});
  const final=renderMail({...job,kind:"finalized"});
  assert.match(initial.body,/候補中/);
  assert.match(final.subject,/單堂社員錄取通知/);
  assert.match(final.body,/免繳學期社費/);
  for(const mail of [initial,final]){
    assert.equal(mail.to,job.to);
    assert.match(mail.htmlBody,/href="https:\/\/nsysuyumyum\.github\.io\/membership">查看錄取結果<\/a>/);
    assert.match(mail.body,/查看錄取結果\nhttps:.*membership/);
    assert.doesNotMatch(mail.htmlBody + mail.body,/NT\$|繳費期限|2027-01-10|匯款資訊/);
  }
  const offer=renderMail({...job,kind:"published",result:"member",offer:true,feeStatus:"unpaid"});
  assert.match(offer.subject,/遞補成功/);
  assert.match(offer.body,/繳費期限 2027-01-10/);
  const submitted=renderMail({...job,kind:"published",result:"member",feeStatus:"reviewing"});
  assert.doesNotMatch(submitted.body,/NT\$|繳費期限/);
  assert.match(renderMail({...base,kind:"held"}).subject,/繳費截止提醒/);
  const member=renderMail({...job,kind:"published",result:"member"});
  assert.match(member.body,/學期社費 NT\$200/);
  assert.match(member.body,/繳費期限 2027-01-10/);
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
      if(action==="claim" && calls.length===2) return {...base,kind:"held",id:"job"};
    };
    if(fail) assert.throws(()=>ctx.sendClubMail(),/結果不明/);
    else ctx.sendClubMail();
    assert.deepEqual(calls,fail?["tick","claim","uncertain"]:["tick","claim","sent","claim"]);
  }
});

test("網站信件模板保留動態狀態、金額與期限，輸入只呈現文字",()=>{
  const copy={sender:"社團",held:"自訂催繳",heldBody:"請留意",actionButton:"<按鈕>",footer:"<信尾>",prefix:"[通知]",confirmed:"已確認",single:"單堂錄取",singleBody:"歡迎加入"};
  const msg=renderMail({...base,kind:"held",copy});
  assert.equal(msg.name,"社團");
  assert.match(msg.subject,/^\[通知\]自訂催繳/);
  assert.ok(msg.body.includes("請留意")&&msg.body.includes(base.deadline)&&msg.body.includes("NT$200"));
  assert.ok(msg.htmlBody.includes("&lt;按鈕&gt;")&&msg.htmlBody.includes("&lt;信尾&gt;"));
  assert.doesNotMatch(renderMail({...base,kind:"confirmed",copy}).body,/應繳|匯款提醒/);
  const single=renderMail({...base,kind:"finalized",result:"single",semester:"春季",copy});
  assert.match(single.subject,/單堂錄取/);
  assert.match(single.body,/歡迎加入/);
  assert.match(single.body,/免繳學期社費/);
});

test("富文字信件保留格式，信件純文字版本保留網址，阻擋不安全連結",()=>{
  const {mailArticle}=vm.runInNewContext(script+"\n;({mailArticle})");
  const data="YY1:"+JSON.stringify([
    ["h2",null,["活動通知"]],
    ["b",null,["<甜點>"]],
    ["a","https://example.org/info",["詳細資訊"]],
    ["a","javascript:alert(1)",["其他"]]
  ]);
  assert.match(mailArticle(data,false),/<h2>活動通知<\/h2><b>&lt;甜點&gt;<\/b>/);
  assert.doesNotMatch(mailArticle(data,false),/javascript:/);
  assert.match(mailArticle(data,true),/詳細資訊 \(https:\/\/example.org\/info\)/);
});

test("長文圖片、底色及行距在自動通知與純文字版本中安全呈現",()=>{
  const {mailArticle}=vm.runInNewContext(script+"\n;({mailArticle})");
  const rich="YY1:"+JSON.stringify([["div",["",0,"","",0,0,0,"#fff0a6","2"],[
    ["img",["https://example.org/cake.png","蛋糕"]],["img",["javascript:alert(1)","bad"]]
  ]]]);
  const html=mailArticle(rich,false);
  assert.match(html,/background-color:#fff0a6;line-height:2/);
  assert.match(html,/<img .*cake.png/);
  assert.doesNotMatch(html,/javascript:/);
  assert.match(mailArticle(rich,true),/蛋糕 \(https:\/\/example.org\/cake.png\)/);
});

test("兩種逾期通知套用自訂主旨與內文，不引導再次繳費",()=>{
  const ctx={}; vm.runInNewContext(script,ctx);
  for (const kind of ["memberExpired","eventExpired"]) {
    const m=ctx.renderMail({...base,kind,semester:"115-2",date:"2027/01/01",copy:{[kind]:"自訂主旨",[kind+"Body"]:"自訂內文"}});
    assert.match(m.subject,/自訂主旨/);
    assert.match(m.body,/自訂內文/);
    assert.doesNotMatch(m.body,/請完成繳費|應繳 NT/);
  }
});
