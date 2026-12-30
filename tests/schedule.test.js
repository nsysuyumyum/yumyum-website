const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const main = fs.readFileSync("js/main.js", "utf8");
const member = fs.readFileSync("js/member.js", "utf8");
const context = { sessionOpen:()=>true, hasQueue: () => false, fmtDate: d => d, remaining: s => s.capacity - 1 };
vm.runInNewContext([
  main.match(/^const esc = .*$/m)[0],
  main.match(/^const paras = .*$/m)[0],
  member.slice(member.indexOf("const sessionParts"), member.indexOf("function regForm")),
  "this.renderText = paras;"
].join("\n"), context);

test("長文字保留空白行並轉義 HTML", () => {
  const output = context.renderText("第一行\n\n<第三行>");
  assert.equal(output, '<p class="long-text">第一行\n\n&lt;第三行&gt;</p>');
  assert.equal(output, context.renderText(["第一行", "", "<第三行>"]));
});

test("列表與詳情逐場顯示時間和地點，詳情保留各場名額", () => {
  const c = { sessions: [
    { id: "a", date: "2027-01-03", time: "13:00–15:00", place: "甲&乙", capacity: 12 },
    { id: "b", date: "2027-01-03", time: "17:30–20:30", place: "<丙>", capacity: 24 }
  ] };
  for (const compact of [true, false]) {
    const rows = context.sessionTable(c, true, compact).split('class="schedule-line"').slice(1);
    assert.equal(rows.length, 2);
    assert.match(rows[0], /13:00–15:00.*甲&amp;乙/s);
    assert.match(rows[1], /17:30–20:30.*&lt;丙&gt;/s);
    if (compact) assert.doesNotMatch(rows.join(""), /data-left/);
    else {
      assert.match(rows[0], /data-left="a">11</);
      assert.match(rows[1], /data-left="b">23</);
    }
  }
});

test("學期社員只能直接報名無候補且仍有空位的場次", () => {
  const ctx = {
    Backend: {live:true, seats:{A:{has_waitlist:true},B:{has_waitlist:false},C:{has_waitlist:false}}},
    remaining:s=>s.id==="B"?0:2, today:()=>"2027-01-01", HOLD_HOURS:24,
    siteCopy:(_,k)=>k, feeFor:()=>0, esc:String, sessionSummary:s=>s.id
  };
  vm.runInNewContext([
    member.slice(member.indexOf("const openSessions"), member.indexOf("function feeFor")),
    member.slice(member.indexOf("function signupSteps"), member.indexOf("function countdownHTML")),
    member.slice(member.indexOf("function waitlistBox"), member.indexOf("const REG_MSG"))
  ].join("\n"),ctx);
  const c={type:"class",mode:"first",sessions:["A","B","C"].map(id=>({id,date:"2027-01-03"}))};
  const form=ctx.regForm(c,{},"member");
  assert.match(form,/value="C"/);
  assert.doesNotMatch(form,/value="[AB]"/);
  const wait=ctx.waitlistBox(c);
  assert.match(wait,/value="A"/);
  assert.match(wait,/value="B"/);
  assert.doesNotMatch(wait,/value="C"/);
  ctx.Backend.seats.A.has_waitlist=false;
  assert.match(ctx.regForm(c,{},"member"),/value="A"/);
});

test("匯款截止取保留後 24 小時與場次開始時間之較早者",()=>{
  const session={id:"s",date:"2027-01-03",time:"18:00–20:00"};
  const ctx={findClass:()=>({sessions:[session]}),serverOffset:0};
  vm.runInNewContext([
    member.slice(member.indexOf("const HOLD_HOURS"),member.indexOf("const localIso")),
    member.slice(member.indexOf("function sessionEnd"),member.indexOf("function hasQueue")),
    "this.expired=holdExpired;this.paymentClosed=paymentClosed;"
  ].join("\n"),ctx);
  const row={sessionId:"s",status:"held",fee:300,createdAt:"2027-01-02T12:00:00+08:00"};
  const deadline=()=>ctx.holdExpiry(row).toISOString();
  assert.equal(deadline(),"2027-01-03T04:00:00.000Z");
  row.createdAt="2027-01-03T08:00:00+08:00";
  assert.equal(deadline(),"2027-01-03T10:00:00.000Z");
  const cutoff=Date.parse(deadline());
  ctx.Date=class extends Date {static now(){return cutoff-1;}};
  assert.equal(ctx.expired(row),false);
  assert.equal(ctx.paymentClosed(session,300),false);
  ctx.serverOffset=1;
  assert.equal(ctx.expired(row),true);
  assert.equal(ctx.paymentClosed(session,300),true);
  assert.equal(ctx.paymentClosed(session,0),false);
  assert.equal(ctx.expired({...row,status:"reviewing"}),false);
  row.fee=0;
  assert.equal(deadline(),"2027-01-03T12:00:00.000Z");
  session.time="01:30";
  assert.equal(ctx.registrationCutoff(session,300),Date.parse("2027-01-03T01:30:00+08:00"));
});
