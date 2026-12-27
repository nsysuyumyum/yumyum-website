const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const api = fs.readFileSync("js/api.js","utf8");
function setup() {
  const actor={id:"staff",role:"staff",sid:"B000000001"};
  const student={id:"student",role:"single",sid:"B000000002"};
  const c={id:"course",mode:"lottery",sessions:[{date:"2027-01-01",id:"past"}]};
  const r={id:"spring",published:false};
  const db={users:[actor,student],applications:[],decisions:[{roundId:r.id,sid:student.sid,decision:"member"}]};
  const ctx={TODAY:"2027-01-02",currentUserId:()=>actor.id,effectiveRole:u=>u.role,
    allClasses:()=>[c],currentRound:()=>r,roundState:()=>"open",setTimeout:fn=>fn(),
    Store:{all:k=>db[k],get:()=>actor,setSetting:(_,v)=>Object.assign(r,v)}};
  vm.runInNewContext(api+"\nthis.api=Api",ctx);
  return {ctx,db,actor,student,r};
}
test("跨日後不接受舊頁面的遞補或登記抽籤",async()=>{
  const {ctx}=setup();
  assert.equal((await ctx.api.staffPromote("past")).code,"session_over");
  assert.equal((await ctx.api.lotteryEnter("past")).code,"session_over");
});
test("幹部不能送出社員申請，截止前不能公布",async()=>{
  const {ctx,r}=setup();
  assert.equal((await ctx.api.submitApplication(r.id,"",{})).code,"staff_no_signup");
  assert.equal((await ctx.api.staffPublish(r.id)).code,"still_open");
  assert.equal(r.published,false);
});
test("名單比對同輪、同帳號與同學號，修正後能公布",async()=>{
  const {ctx,r,db,student,actor}=setup();
  ctx.roundState=()=>"closed";
  for (const app of [{roundId:"old",userId:student.id},{roundId:r.id,userId:actor.id}]) {
    db.applications.push({...app,sid:student.sid});
    assert.equal((await ctx.api.staffPublish(r.id)).code,"not_applied");
    assert.equal(r.published,false);
  }
  db.applications.push({roundId:r.id,userId:student.id,sid:student.sid.toLowerCase()});
  assert.equal((await ctx.api.staffPublish(r.id)).ok,true);
  assert.equal(r.published,true);
});
