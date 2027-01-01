const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const source = fs.readFileSync("js/staff-membership.js", "utf8");

test("中選草稿沿用申請匯出欄位、答案及草稿結果", () => {
  const applications = [{sid:"B123456789",name:"測試",email:"test@example.org",createdAt:"2026-12-01T00:00:00Z",answers:{q0:"答案"}}];
  const preview = {querySelector:()=>null, innerHTML:""};
  let captured;
  const ctx = {r:{id:"r",questions:["問題"]}, winners:["B123456789","B000000000"], preview,
    upper:v=>String(v||"").toUpperCase(), eligibleApplicants:()=>new Set(["B123456789"]),
    apps:()=>applications, Store:{all:()=>[]}, RESULT_LABEL:{member:"學期社員"}, esc:String,
    ranks:[],box:{querySelector:()=>({textContent:"",querySelector:()=>({innerHTML:"",querySelector:()=>null})})},
    editableTable:(id,cols,rows)=>{captured={id,cols,rows};return "table";}};
  vm.runInNewContext(source.slice(source.indexOf("function appCols("),source.indexOf("function feeCols(")) +
    source.slice(source.indexOf("  function refreshCandidates()"),source.indexOf("  if (preview)")) + "\nrefreshCandidates();",ctx);
  assert.equal(captured.id,"winner-preview");
  assert.deepEqual(Array.from(captured.cols,c=>c.label),["姓名","申請時間","學號","系級","Email","問題","匯入的結果"]);
  assert.equal(captured.cols[5].text(captured.rows[0]),"答案");
  assert.equal(captured.cols[6].text(captured.rows[0]),"學期社員");
  assert.equal(captured.rows.length,1);
  assert.match(preview.innerHTML,/B000000000/);
});
