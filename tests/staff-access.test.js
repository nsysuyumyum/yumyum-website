const assert = require("node:assert/strict");
const { test } = require("node:test");
const vm = require("node:vm");
const src = require("node:fs").readFileSync(__dirname + "/../js/member.js", "utf8");
class Element {
  children = [];
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = nodes; }
  add(option) { this.value ||= option.value; }
  replaceWith(node) { this.replacement = node; }
  setAttribute() {}
  focus() {}
}
for (const enrolled of [true, false]) {
  test(enrolled ? "已綁定的幹部完成二次驗證" : "新幹部設定 TOTP", async () => {
    let reloads = 0, enrollments = 0;
    const requests = [];
    const mfa = {
      listFactors: async () => ({ data: { totp: enrolled ? [{ id: "known", status: "verified" }] : [] } }),
      enroll: async () => {
        enrollments++;
        return { data: { id: "new", totp: { qr_code: "test-image" } } };
      },
      challengeAndVerify: async ({ factorId, code }) => {
        requests.push(factorId);
        return { error: code !== "012345" };
      },
    };
    const box = new Element();
    vm.runInNewContext(src.slice(src.indexOf("function renderStaffAccess(")) + "\nrenderStaffAccess(box)", {
      box, Backend: { scope: "mfa", client: { auth: { mfa } } },
      document: { createElement: () => new Element() },
      Option: class { constructor(label, value) { this.value = value; } },
      location: { reload() { reloads++; } },
    });
    const start = box.children[0];
    await start.onclick();
    assert.equal(enrollments, enrolled ? 0 : 1);
    const form = start.replacement;
    const input = form.children.at(-2);
    const submit = () => form.onsubmit({ preventDefault() {} });
    input.value = "111111";
    await submit();
    assert.equal(reloads, 0);
    assert.equal(input.value, "");
    input.value = "012345";
    await submit();
    assert.equal(reloads, 1);
    assert.deepEqual(requests, Array(2).fill(enrolled ? "known" : "new"));
  });
}
