const assert = require("node:assert/strict");
const { test } = require("node:test");
const vm = require("node:vm");
const src = require("node:fs").readFileSync(__dirname + "/../js/main.js", "utf8");
const staffRule = src.split("\n").find(line => line.startsWith("const isStaff ="));
const manageRule = require("node:fs").readFileSync("js/backend.js","utf8").split("\n").find(line=>line.includes("const canManage ="));
for (const [role, scope, content, operations] of [
  ["staff","content",false,false], ["staff","operations",false,false],
  ["staff","both",true,true], ["staff","unassigned",false,false],
  ["member","both",false,false]
]) {
  test(`${role} / ${scope} 僅開放統一幹部權限`, () => {
    const ctx = { currentUser: () => ({role}), Store: {live:true},
      Backend: {canManage: vm.runInNewContext(manageRule+"\ncanManage",{scope})} };
    const check = vm.runInNewContext(staffRule + "\nisStaff", ctx);
    assert.equal(check("content"),content);
    assert.equal(check("operations"),operations);
  });
}
