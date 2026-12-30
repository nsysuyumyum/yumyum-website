const {test} = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const src = require("node:fs").readFileSync("js/backend.js","utf8");
const queue = src.slice(src.indexOf("let chain = Promise.resolve()"),src.indexOf('window.addEventListener("beforeunload"'));

for (const restored of [true,false]) {
  test("名單儲存失敗後，重新載入" + (restored ? "成功才允許後續任免" : "失敗仍阻擋任免"), async()=>{
    const {save,flush} = vm.runInNewContext(queue + "\n({save,flush})", {
      queueMicrotask, setTimeout, ORDER:[], uploadPending:async()=>{},
      pushSettings:async()=>{throw Error("failed");}, reportError:()=>{}, toast:()=>{}, errorText:String,
      reload:async()=>{if(!restored) throw Error("offline");}
    });
    save();
    assert.equal(await flush(),false);
    assert.equal(await flush(),restored);
  });
}
