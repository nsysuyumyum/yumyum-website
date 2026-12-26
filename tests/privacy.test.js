const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const source = name => fs.readFileSync(__dirname + "/../js/" + name + ".js", "utf8");
const esc = source("main").match(/^const esc = .*$/m)[0];
const media = vm.runInNewContext(esc + "\n" + source("media") + "\nMedia");
assert.equal(media.imageAttr("assets/photo.png"), "assets/photo.png");
assert.equal(media.imageAttr("https://example.org/a?x=1&y=2"), "https://example.org/a?x=1&amp;y=2");
assert.equal(media.imageAttr("data:image/png;base64,AAAA"), "data:image/png;base64,AAAA");
assert.equal(media.imageAttr("file:///photo.png"), "data:,");
assert.match(media.frame({ src: 'a"b.png', caption: "<test>" }), /a&quot;b.png.*&lt;test&gt;/);

const localStorage = {
  getItem(k) { return this[k] ?? null; },
  setItem(k, v) { this[k] = v; },
  removeItem(k) { delete this[k]; },
};
// 在隔離環境取得內部函式，不啟動 SDK 或連線。
const backend = source("backend").replace("return { live, init,", "return { readCache, writeCache, login: () => session = {}, live, init,");
const cache = vm.runInNewContext(backend + "\nBackend", {
  URL, URLSearchParams, localStorage, location: { hostname: "localhost", search: "" },
  window: { addEventListener() {} },
  document: { body: { dataset: { page: "home" } } },
});
const save = tables => cache.writeCache(JSON.stringify({ tables }), tables);
save({ news: [] });
assert.ok(cache.readCache());
save({ users: [] });
assert.equal(cache.readCache(), null);
save({ albums: [{ members_only: true }] });
assert.equal(cache.readCache(), null);
save({ news: [] });
cache.login();
assert.equal(cache.readCache(), null);
save({ news: [] });
assert.equal(Object.keys(localStorage).some(k => k.startsWith("ym-cache")), false);

const { test } = require("node:test");
test("剪貼簿和 CSV 匯出保留欄位邊界，公式樣式的文字以純文字輸出", async () => {
  const main = source("main"), staff = source("staff");
  let clipboard, csv;
  const context = {
    window: {}, Blob, toast() {},
    navigator: { clipboard: { writeText(value) { clipboard = value; } } },
    saveBlob(blob) { csv = blob; },
  };
  vm.runInNewContext(main.slice(main.indexOf("function sheetText(")) + "\n" +
    staff.slice(staff.indexOf("function exportRows("), staff.indexOf("async function copySheet(")) +
    staff.match(/async function copySheet[\s\S]*?\n}/)[0] + "\nloadXlsx = async () => {};", context);
  const cols = [{ label: "姓名", key: "name" }, { label: "備註", key: "note" }];
  const rows = [{ name: "  =1+1", note: '小美, "A"\r\n同組' }];
  await context.copySheet(cols, rows);
  await context.downloadSheet("名單", cols, rows);
  assert.equal(clipboard, "姓名\t備註\n'  =1+1\t小美, \"A\"  同組");
  assert.equal(await csv.text(), '"姓名","備註"\r\n"\'  =1+1","小美, ""A""  同組"');
  assert.equal(context.sheetLine([-12, "00123", "\t+1", "@文字", "＝文字"]), "-12\t00123\t' +1\t'@文字\t'＝文字");
  assert.equal(rows[0].name, "  =1+1");
});
test("正式版錯誤提示及日誌不含伺服器原始資料", () => {
  const logs = [];
  const api = vm.runInNewContext(source("backend").replace("return { live, init,",
    "return { reportError, errorText, live, init,") + "\nBackend", {
    URL, URLSearchParams, location: { hostname: "example.github.io", search: "" },
    window: { addEventListener() {} }, document: { body: null },
    Api: {}, console: { warn: (...args) => logs.push(args) },
  });
  const error = { message: "private@example.org", status: 403 };
  api.reportError(error);
  assert.deepEqual(logs, [["資料請求失敗 HTTP 403"]]);
  assert.doesNotMatch(api.errorText(error), /private/);
  assert.equal(api.errorText({ message: "permission denied" }), "沒有權限");
});
test("私有照片上傳失敗時不會切換到公開空間", async () => {
  const buckets = [];
  const item = { src: "data:image/png;base64,AAAA" };
  const client = { storage: { from(name) {
    buckets.push(name);
    return { upload: async () => ({ error: new Error("upload failed") }) };
  } } };
  const api = vm.runInNewContext(source("backend").replace("return { live, init,",
    "return { uploadPending, setup(c, it) { client = c; db.albums.push({ membersOnly: true, photos: [it] }); }, live, init,") + "\nBackend", {
    URL, URLSearchParams, crypto: require("node:crypto"), fetch, location: { hostname: "localhost", search: "" },
    window: { addEventListener() {} }, document: { body: { dataset: { page: "gallery-detail" } } },
  });
  api.setup(client, item);
  await assert.rejects(api.uploadPending(), /upload failed/);
  assert.deepEqual(buckets, ["club-albums"]);
  assert.equal(media.imageAttr("private:test.jpg"), "data:,");
  media.setPrivateUrl("test.jpg", "https://example.org/signed");
  assert.equal(media.imageAttr("private:test.jpg"), "https://example.org/signed");
});
test("頁面安全政策與兩個外部腳本的完整性設定保持一致", () => {
  const hashes = ["backend", "staff"].map(name => source(name).match(/s\.integrity = "(sha384-[^"]+)"/)[1]);
  const root = __dirname + "/../";
  for (const file of fs.readdirSync(root).filter(name => name.endsWith(".html"))) {
    const html = fs.readFileSync(root + file, "utf8");
    const policy = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
    for (const hash of hashes) assert.ok(policy.includes("'" + hash + "'"), file);
    const preload = html.match(/<link rel="preload" as="script"[^>]+>/);
    if (["login.html", "event-detail.html"].includes(file)) assert.ok(preload);
    if (preload) assert.ok(preload[0].includes('integrity="' + hashes[0] + '" crossorigin="anonymous"'));
    assert.doesNotMatch(html, /<script>|\son(?:load|error|click)=/i);
    assert.doesNotMatch(policy.match(/script-src [^;]+/)[0], /unsafe-/);
  }
});
