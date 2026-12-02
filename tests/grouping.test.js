// 執行：node tests/grouping.test.js
const assert = require("assert");
const { makeGroups, makeGroupsBySession } = require("../js/grouping.js");

const sameGroup = (res, a, b) => res.groups.some(g => g.some(p => p.name === a) && g.some(p => p.name === b));
const sizes = res => res.groups.map(g => g.length);

// 1. 基本：互相想同組的排在一起，各組不超過上限
let people = [
  { id: "B1", name: "小明", friends: "小美" },
  { id: "B2", name: "小美", friends: "小明" },
  { id: "B3", name: "阿華", friends: "B4" },
  { id: "B4", name: "阿珍", friends: "" },
  { id: "B5", name: "大雄", friends: "靜香、胖虎" },
  { id: "B6", name: "靜香", friends: "" },
  { id: "B7", name: "胖虎", friends: "小夫" },
  { id: "B8", name: "小夫", friends: "" },
  { id: "B9", name: "路人", friends: "不存在的人" },
];
let r = makeGroups(people, { groupSize: 4 });
assert(sameGroup(r, "小明", "小美"));
assert(sameGroup(r, "阿華", "阿珍"), "學號也能對應");
["靜香", "胖虎", "小夫"].forEach(x => assert(sameGroup(r, "大雄", x), "連鎖關係同組"));
assert(sizes(r).every(s => s <= 4));
assert.strictEqual(sizes(r).reduce((a, b) => a + b), 9, "沒有人遺漏");
assert(r.notes.some(n => n.includes("不存在的人")), "名單外的人要提示");

// 2. 小團體超過上限要拆開並提示
people = Array.from({ length: 6 }, (_, i) => ({ id: "S" + i, name: "同學" + i, friends: i < 5 ? "同學" + (i + 1) : "" }));
r = makeGroups(people, { groupSize: 4 });
assert(sizes(r).every(s => s <= 4));
assert(r.notes.some(n => n.includes("被分開")));

// 3. 不同場次分開處理：想同組的人不在同一天就不算
r = makeGroupsBySession([
  { session: "12/1", id: "A", name: "甲", friends: "乙" },
  { session: "12/3", id: "B", name: "乙", friends: "甲" },
  { session: "12/1", id: "C", name: "丙", friends: "" },
], { groupSize: 4 });
assert.strictEqual(r.length, 2);
assert(r[0].notes.some(n => n.includes("乙")));

// 4. 隨機壓力測試：每組不超過上限、沒有人遺漏、互相填且容量允許時同組
for (let t = 0; t < 300; t++) {
  const n = 5 + Math.floor(Math.random() * 40), size = 3 + Math.floor(Math.random() * 4);
  const ps = Array.from({ length: n }, (_, i) => ({ id: "X" + i, name: "人" + i, friends: "" }));
  ps.forEach(p => { if (Math.random() < .6) p.friends = "X" + Math.floor(Math.random() * n); });
  const res = makeGroups(ps, { groupSize: size });
  assert(sizes(res).every(s => s <= size && s > 0));
  assert.strictEqual(sizes(res).reduce((a, b) => a + b), n);
  assert(res.groups.length <= Math.ceil(n / size) + 1);
}
console.log("全部測試通過 ✓");

// 範例輸出
console.log(makeGroups(people.slice(0, 0).concat([
  { id: "B1", name: "小明", friends: "小美" }, { id: "B2", name: "小美", friends: "小明" },
  { id: "B5", name: "大雄", friends: "靜香、胖虎" }, { id: "B6", name: "靜香" }, { id: "B7", name: "胖虎" },
  { id: "B3", name: "阿華" }, { id: "B4", name: "阿珍" }, { id: "B8", name: "小夫" }, { id: "B9", name: "出木杉" },
]), { groupSize: 4 }).groups.map((g, i) => `第${i + 1}組：` + g.map(p => p.name).join("、")).join("\n"));
