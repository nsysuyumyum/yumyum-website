const {test} = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const clock = fs.readFileSync("js/member.js","utf8").match(/^const (?:taipeiTime|holdMinute) = .*$/gm).join("\n");
const source = clock + "\n" + fs.readFileSync("js/api.js","utf8");

function demo(fee) {
  const reg = {id:"registration", userId:"student", fee, createdAt:"2025-01-02T04:30:57Z", status:"held"};
  const actor = {id:"student", role:"single"};
  const api = vm.runInNewContext(source + "\nApi", {
    currentUserId:()=>actor.id, effectiveRole:u=>u.role, setTimeout:fn=>fn(),
    expireHolds(){}, serverOffset:0,
    Store:{
      get:table=>table==="users"?actor:reg,
      update:(_,id,patch)=>{assert.equal(id,reg.id);Object.assign(reg,patch);}
    }
  });
  return {api,reg,actor};
}

test("匯款資料送出與重送均停在待對帳，只有幹部能確認一次", async()=>{
  const {api,reg,actor}=demo(300);
  assert.equal((await api.complete(reg.id,"","01234","2025-01-02 12:29")).code,"before_hold");
  assert.equal(reg.status,"held");
  const submit=()=>api.complete(reg.id,"","01234","2025-01-02 12:30");
  assert.equal((await submit()).status,"reviewing");
  assert.equal((await submit()).status,"reviewing");
  assert.equal(await api.confirmPayment(reg),false);
  assert.equal(reg.status,"reviewing");
  Object.assign(actor,{role:"staff",id:"officer"});
  assert.equal(await api.confirmPayment(reg),true);
  assert.equal(reg.status,"confirmed");
  assert.equal(await api.confirmPayment(reg),false);
});

test("付費名額未送出匯款資料前不能確認，免繳費可直接完成", async()=>{
  const {api,reg,actor}=demo(300);
  actor.role="staff";
  assert.equal(await api.confirmPayment(reg),false);
  assert.equal(reg.status,"held");
  const free=demo(0);
  assert.equal((await free.api.complete(free.reg.id,"","","")).status,"confirmed");
});
