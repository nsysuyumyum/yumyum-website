const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const member = fs.readFileSync("js/member.js","utf8");
const page = fs.readFileSync("js/membership.js","utf8");
const render = vm.runInNewContext([
  member.match(/^const taipeiTime = .*$/m)[0],
  member.match(/^const endOfDay = .*$/m)[0],
  member.slice(member.indexOf("function roundState"),member.indexOf("function effectiveRole")),
  member.slice(member.indexOf("function bankReady"),member.indexOf('document.addEventListener("click", async e =>')),
  page.slice(0,page.indexOf("function membershipSystemHTML")),
  "membershipStatusHTML"
].join("\n"),{
  siteCopy:(_,k)=>({receipt:"已收到你的申請",pending:"定案",chosen:"繳清",waiting:"候補",overdue:"逾期"}[k]||k),
  NOW:()=>"2027-03-10T12:00:00", esc:String, fmtDate:s=>s||"", BANK:{bank:"000",account:"00000000",name:"測試用"}, loginLink:()=>"login.html?next=membership.html",
  SiteContent:{text:()=>"申請期間：僅開放學期社員申請。"}, benefitsHTML:()=>"", transferTimeField:()=>"", paras:String
});
const open = {semester:"春季",openAt:"2027-03-10T12:00:00",closeAt:"2027-03-11",semesterFee:2000};
const published = {...open,published:true};
const final = {...published,finalized:true};
const student = {name:"測試",sid:"B123456789",email:"demo@example.org",savedRole:"general"};

test("社員申請時段、訪客、幹部與重複申請的畫面",()=>{
  assert.match(render(null),/非申請期間/);
  for (const round of [null, {...open,openAt:"2027-03-11"}, published])
    assert.doesNotMatch(render(round,student),/href="event\.html/);
  assert.match(render({...open,openAt:"2027-03-11"}),/距離開放/);
  assert.match(render(open,null),/登入後申請/);
  assert.match(render(open,{savedRole:"staff"}),/不需要申請/);
  assert.match(render(open,student),/id="apply-form"/);
  const sent=render(open,student,{created_at:open.openAt});
  assert.match(sent,/已收到你的申請/);
  assert.doesNotMatch(sent,/id="apply-form"/);
  assert.match(render({...open,openAt:"2027-03-01",closeAt:"2027-03-09"},student),/已截止・待公布/);
});

test("社員初選、待對帳、繳清和定案顯示相符，避免再催繳",()=>{
  const app={result:"member"};
  assert.match(render(published,student,app),/id="fee-form"/);
  const reviewing=render(published,{...student,feeStatus:"reviewing",feeLast5:"01234"},app);
  assert.match(reviewing,/等待幹部對帳/);
  assert.doesNotMatch(reviewing,/id="fee-form"/);
  const paid={...student,feeStatus:"paid"};
  assert.match(render(published,paid,app),/等最終名單公布/);
  assert.match(render(final,paid,app),/學期社費已繳清/);
});

test("候補、未錄取及最終單堂社員無學期繳費表單",()=>{
  const single={result:"single"};
  assert.match(render(published,student,single),/未中選/);
  assert.match(render(published,student,{...single,rank:3}),/候補第 3 位/);
  assert.match(render(published,student,{...single,expired:true}),/繳費逾期申請失敗/);
  assert.match(render(final,student,single),/單堂社員/);
  assert.match(render(final,student,{result:"none"}),/沒有錄取/);
  for(const round of [published,final]) for(const result of ["single","none"])
    assert.doesNotMatch(render(round,student,{result}),/id="fee-form"/);
});

test("申請資料唯讀且不重複，舊題號與選項保留",()=>{
  const html=render({...open,questions:["姓名","學號","系級","Email","喜好",
    {id:"q-choice",type:"multi",label:"甜點",required:true,options:["蛋糕","餅乾"]}]},student);
  assert.equal((html.match(/<dd id="a-/g)||[]).length,4);
  assert.match(html,/<dd id="a-email">demo@example.org<\/dd>/);
  assert.doesNotMatch(html,/<input[^>]+id="a-/);
  assert.doesNotMatch(html,/name="q[0-3]"|比較社員權益/);
  assert.match(html,/name="q4"/);
  assert.equal((html.match(/name="q-choice"/g)||[]).length,2);
  assert.doesNotMatch(render({...open,closeAt:"2027-03-09"},null),/audience=general/);
});
