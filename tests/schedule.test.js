const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const main = fs.readFileSync("js/main.js", "utf8");
const member = fs.readFileSync("js/member.js", "utf8");
const context = { fmtDate: d => d, remaining: s => s.capacity - 1 };
vm.runInNewContext([
  main.match(/^const esc = .*$/m)[0],
  main.match(/^const paras = .*$/m)[0],
  member.slice(member.indexOf("const sessionSummary"), member.indexOf("function regForm")),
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
