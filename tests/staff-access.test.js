const assert = require("node:assert/strict");
const { test } = require("node:test");
const vm = require("node:vm");
const src = require("node:fs").readFileSync(__dirname + "/../js/staff.js", "utf8");
const staffRule = src.split("\n").find(line => line.startsWith("const isStaff ="));
for (const [role, scope, content, operations] of [
  ["staff","content",true,false], ["staff","operations",false,true],
  ["staff","both",true,true], ["staff","unassigned",false,false],
  ["member","both",false,false]
]) {
  test(`${role} / ${scope} 登入後依職務開放管理功能`, () => {
    const ctx = { currentUser: () => ({role}), Store: {live:true},
      Backend: {canManage: area => scope === "both" || scope === area} };
    const check = vm.runInNewContext(staffRule + "\nisStaff", ctx);
    assert.equal(check("content"),content);
    assert.equal(check("operations"),operations);
  });
}
