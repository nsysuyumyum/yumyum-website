const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.join(__dirname, "..");
const read = name => fs.readFileSync(path.join(root, name), "utf8");

test("每一頁的導覽和頁尾都隨 HTML 顯示，手機選單最先啟動", () => {
  for (const file of fs.readdirSync(root).filter(f => f.endsWith(".html"))) {
    const html = read(file);
    assert.match(html, /class="header-bar"/, file);
    assert.match(html, /class="site-footer"/, file);
    assert.match(html, /id="site-fonts" media="print"/, file);
    const scripts = [...html.matchAll(/<script defer src="(js\/[^?]+)\?v=/g)].map(m => m[1]);
    assert.equal(scripts[0], "js/navigation.js", file);
    for (const src of scripts) new vm.Script(read(src), { filename: src });
    assert.equal(scripts.includes("js/registration.js"), file === "event-detail.html");
    assert.equal(scripts.includes("js/staff.js"), false);
    assert.equal(scripts.includes("js/membership.js"), file === "membership.html");
    assert.equal(scripts.includes("js/grouping.js"), ["grouping.html","event-detail.html"].includes(file));
  }
});

async function requests(page, signedIn = false) {
  const urls = [];
  const user = { id: "test" };
  const session = signedIn ? { user, access_token: "test", expires_at: 9999999999 } : null;
  const api = vm.runInNewContext(read("js/backend.js") + "\nBackend", {
    URL, URLSearchParams, Api: {}, Store: { attach() {} }, setTimeout() {}, console, serverOffset: 0, today:()=> "2026-12-26",
    location: { hostname: "example.github.io", search: "" },
    document: { body: { dataset: { page } }, documentElement: { classList: { add() {} } } },
    localStorage: {
      getItem: k => k.endsWith("-auth-token") ? JSON.stringify(session) : null,
      setItem() {}, removeItem() {},
    },
    window: { addEventListener() {}, supabase: { createClient: () => ({
      auth: { getSession: async () => ({ data: { session } }), onAuthStateChange() {} },
    }) } },
    fetch: async url => {
      const route = url.split("/rest/v1/")[1];
      urls.push(route);
      const name = route.split("?")[0];
      const payload = { profiles: [{ ...user, role: "staff" }], "rpc/staff_scope": "both",
        "rpc/club_staff_directory": { test: "both" }, "rpc/server_now": new Date().toISOString(),
        "rpc/expire_holds": 0 };
      return { ok: true, json: async () => payload[name] ?? [] };
    },
  });
  await api.init();
  await api.refreshed;
  return urls;
}
test("訪客 FAQ 和關於我們共用設定查詢，內容列表另查一張表", async () => {
  assert.match((await requests("faq")).join(), /^settings\?.*cms_faq/);
  for (const page of ["news", "gallery", "recipe", "about"]) {
    assert.equal((await requests(page)).length, page === "about" ? 1 : 2, page);
  }
});
test("幹部一般瀏覽只查本人，管理頁仍載入對應的權限與名單", async () => {
  const gallery = await requests("gallery", true);
  assert.ok(gallery.includes("profiles?select=*&id=eq.test"));
  assert.ok(!gallery.some(p => /registrations|waitlist|lottery|applications|decisions|expire_holds/.test(p)));
  const members = await requests("members", true);
  assert.ok(members.includes("rpc/club_staff_directory"));
  assert.ok(members.includes("profiles?select=*"));
  assert.ok(!members.some(p => p.startsWith("classes?")));
  const activity = await requests("event-detail", true);
  assert.ok(!activity.some(p=>p.startsWith("lottery_entries")));
  for (const t of ["registrations", "waitlist"]) assert.ok(activity.includes(t + "?select=*"));
});

test("舊網址轉到主站時保留查詢參數與頁內定位", () => {
  const legacy = path.join(root, "yumyum-website");
  const files = fs.readdirSync(legacy).filter(f => f.endsWith(".html"));
  assert.equal(files.length, 17);
  for (const file of files) {
    const target = file === "index.html" ? "home" : path.basename(file, ".html");
    const script = read("yumyum-website/" + file).match(/<script>(.*?)<\/script>/)[1];
    const location = { search: "?id=a%26b", hash: "#action-box", replace(url) { this.url = url; } };
    vm.runInNewContext(script, { location });
    assert.equal(location.url, "/" + target + location.search + location.hash);
    assert.ok(read(target + ".html").includes('content="https://nsysuyumyum.github.io/' + target + '"'));
  }
});
