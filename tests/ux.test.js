const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const read = file => fs.readFileSync("js/" + file + ".js", "utf8");

test("登入後僅返回站內活動或入社頁", () => {
  const main = read("main");
  const target = vm.runInNewContext(main.slice(main.indexOf("function loginTarget"), main.indexOf("function accountLinks")) + "\nloginTarget", { URLSearchParams });
  for (const bad of [null, "", "https://example.org/", "//example.org", "event-detail.html?id=", "members.html"]) {
    assert.equal(target(bad), "profile.html");
  }
  assert.equal(target("membership.html"), "membership.html");
  assert.equal(target("event-detail.html?id=x&other=y"), "event-detail.html?id=x");
  assert.equal(target("event-detail.html?id=a%26b"), "event-detail.html?id=a%26b");
});

test("手機選填，支援國碼及常用分隔符號", () => {
  const valid = vm.runInNewContext(read("api") + "\nvalidPhone");
  for (const phone of ["", "  ", "0912-345-678", "+886 912 345 678", "+1 (415) 123-4567"]) {
    assert.equal(valid(phone), true, phone);
  }
  for (const phone of ["abc", "0912", "09ab123456", "+8860912345678", "1234567890", "--------"]) {
    assert.equal(valid(phone), false, phone);
  }
});

test("收款設定缺漏、未替換範例時停用付費表單", () => {
  const member = read("member");
  const BANK = { bank:"000", account:"00000000", name:"測試用" };
  const ready = vm.runInNewContext(member.slice(member.indexOf("function bankReady"), member.indexOf("function bankNotice")) + "\nbankReady", { BANK });
  assert.equal(ready(), true);
  for (const [key, value] of [["bank",""], ["account","（帳號）"], ["name"," "], ["name","（戶名）"], ["bank","1234"]]) {
    const old = BANK[key];
    BANK[key] = value;
    assert.equal(ready(), false);
    BANK[key] = old;
  }
});
