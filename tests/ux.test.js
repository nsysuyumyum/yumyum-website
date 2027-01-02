const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const read = file => fs.readFileSync("js/" + file + ".js", "utf8");

test("登入後僅返回站內活動或入社頁", () => {
  const main = read("main");
  const target = vm.runInNewContext(main.slice(main.indexOf("function loginTarget"), main.indexOf("function accountLinks")) + "\nloginTarget", { URLSearchParams });
  for (const bad of [null, "", "https://example.org/", "//example.org", "event-detail?id=", "members"]) {
    assert.equal(target(bad), "profile");
  }
  assert.equal(target("membership.html"), "membership");
  assert.equal(target("event-detail.html?id=a%26b"), "event-detail?id=a%26b");
  assert.equal(target("membership"), "membership");
  assert.equal(target("event-detail?id=x&other=y"), "event-detail?id=x");
  assert.equal(target("event-detail?id=a%26b"), "event-detail?id=a%26b");
});

test("入社申請不收集手機，也不匯出電話欄位", () => {
  assert.doesNotMatch(read("membership"), /a-phone|name="phone"|type="tel"/);
  assert.doesNotMatch(read("staff-membership"), /key:\s*"phone"/);
  assert.doesNotMatch(read("backend"), /p_phone|r\.phone/);
});

test("收款設定缺漏、未替換範例時停用付費表單", () => {
  const member = read("member");
  const BANK = { bank:"000", account:"00000000" };
  const ready = vm.runInNewContext(member.slice(member.indexOf("function bankReady"), member.indexOf("function bankNotice")) + "\nbankReady", { BANK });
  assert.equal(ready(), true);
  for (const [key, value] of [["bank",""], ["account","（帳號）"], ["bank","1234"]]) {
    const old = BANK[key];
    BANK[key] = value;
    assert.equal(ready(), false);
    BANK[key] = old;
  }
});
