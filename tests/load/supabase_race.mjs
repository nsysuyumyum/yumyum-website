// =========================================================
// 正式上線前的壓力測試：模擬很多人同時搶同一個場次（打真的 Supabase）
//
// 用法（在 repo 根目錄）：
//   SUPABASE_URL=https://xxxx.supabase.co \
//   SUPABASE_ANON_KEY=... \
//   SUPABASE_SERVICE_ROLE_KEY=... \
//   SUPABASE_JWT_SECRET=... \
//   node tests/load/supabase_race.mjs 300 24
//     第一個數字：同時搶的人數（預設 300）；第二個：名額（預設 24）
//
// 金鑰在 Supabase 後台 Project Settings → API；JWT secret 在 JWT Keys（Legacy JWT secret）。
// service role key 有最高權限，只在自己電腦上用，絕對不要放進網站或 GitHub。
// 腳本會建立測試帳號與一個測試活動，跑完自動刪除，不會動到正式資料。
// =========================================================
import crypto from "node:crypto";

const URL_ = process.env.SUPABASE_URL, ANON = process.env.SUPABASE_ANON_KEY;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY, SECRET = process.env.SUPABASE_JWT_SECRET;
const N = +(process.argv[2] || 300), CAP = +(process.argv[3] || 24);
if (!URL_ || !ANON || !SERVICE || !SECRET) { console.error("請設定 SUPABASE_URL、SUPABASE_ANON_KEY、SUPABASE_SERVICE_ROLE_KEY、SUPABASE_JWT_SECRET"); process.exit(1); }

const b64 = o => Buffer.from(typeof o === "string" ? o : JSON.stringify(o)).toString("base64url");
function jwt(sub) {
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub, role: "authenticated", aud: "authenticated", iat: now, exp: now + 3600 })}`;
  return `${body}.${crypto.createHmac("sha256", SECRET).update(body).digest("base64url")}`;
}
const admin = { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, "Content-Type": "application/json" };
async function req(path, opts = {}) {
  const r = await fetch(URL_ + path, opts);
  const text = await r.text();
  if (!r.ok) throw new Error(`${r.status} ${path} ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : null;
}
const tag = `loadtest-${Date.now()}`;

async function setup() {
  console.log(`建立 ${N} 個測試帳號…`);
  const ids = [];
  for (let i = 0; i < N; i += 20) {
    const batch = await Promise.all(Array.from({ length: Math.min(20, N - i) }, (_, k) =>
      req("/auth/v1/admin/users", { method: "POST", headers: admin, body: JSON.stringify({ email: `${tag}-${i + k}@example.com`, password: crypto.randomUUID(), email_confirm: true }) })));
    ids.push(...batch.map(u => u.id));
  }
  await req("/rest/v1/profiles", { method: "POST", headers: { ...admin, Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify(ids.map((id, i) => ({ id, email: `${tag}-${i}@example.com`, name: `測試${i}`, sid: `${tag}-${i}`, dept: "測試", role: "general" }))) });
  const past = new Date(Date.now() - 3600e3).toISOString(), future = new Date(Date.now() + 86400e3).toISOString();
  await req("/rest/v1/classes", { method: "POST", headers: admin, body: JSON.stringify({ id: tag, type: "event", title: "壓力測試（會自動刪除）", signup: true,
    member_open: past, single_open: past, public_open: past, fee: 300 }) });
  await req("/rest/v1/sessions", { method: "POST", headers: admin, body: JSON.stringify({ id: `${tag}-s`, class_id: tag, date: future.slice(0, 10), capacity: CAP }) });
  return ids;
}

async function race(ids) {
  console.log(`\n${N} 人同時搶 ${CAP} 個名額…`);
  const t0 = performance.now();
  const results = await Promise.all(ids.map(async id => {
    const s = performance.now();
    try {
      const r = await fetch(`${URL_}/rest/v1/rpc/register_session`, { method: "POST",
        headers: { apikey: ANON, Authorization: `Bearer ${jwt(id)}`, "Content-Type": "application/json" },
        body: JSON.stringify({ p_session: `${tag}-s`, p_friends: "", p_last5: "12345", p_request: crypto.randomUUID() }) });
      const j = await r.json();
      return { code: r.ok ? j.code : `HTTP ${r.status}`, ms: performance.now() - s };
    } catch (e) { return { code: "網路錯誤", ms: performance.now() - s }; }
  }));
  const total = performance.now() - t0;
  const codes = {};
  results.forEach(r => codes[r.code] = (codes[r.code] || 0) + 1);
  const ms = results.map(r => r.ms).sort((a, b) => a - b);
  console.log("結果：", codes);
  console.log(`全部完成 ${(total / 1000).toFixed(2)} 秒；回應時間 中位數 ${ms[ms.length >> 1].toFixed(0)}ms、最慢 5% ${ms[Math.floor(ms.length * .95)].toFixed(0)}ms`);
  const rows = await req(`/rest/v1/registrations?session_id=eq.${tag}-s&status=neq.cancelled&select=user_id`, { headers: admin });
  const uniq = new Set(rows.map(r => r.user_id)).size;
  console.log(rows.length === CAP && uniq === CAP ? `🎉 剛好 ${CAP} 人報名成功，沒有超賣、沒有重複` : `❌ 有效報名 ${rows.length} 筆、${uniq} 人（名額 ${CAP}）`);
}

async function cleanup(ids) {
  console.log("\n清除測試資料…");
  await req(`/rest/v1/classes?id=eq.${tag}`, { method: "DELETE", headers: admin });
  for (let i = 0; i < ids.length; i += 20) await Promise.all(ids.slice(i, i + 20).map(id => req(`/auth/v1/admin/users/${id}`, { method: "DELETE", headers: admin }).catch(() => {})));
  console.log("完成");
}

const ids = await setup();
try { await race(ids); } finally { await cleanup(ids); }
