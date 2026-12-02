/* =========================================================
   社課分組邏輯
   規則：報名時填的「想同組的人」如果也在同一個場次（同一天）的名單裡，就排在同一組。

   輸入：同一個場次的報名名單
     [{ id: "B123456789", name: "王小明", friends: "陳小美、B124000000" }, ...]
     friends 可以填姓名或學號，用頓號、逗號、空白分隔都可以。
   選項：{ groupSize: 每組人數上限 }
   輸出：{ groups: [[人, 人...], ...], notes: [說明...] }

   做法：
   1. 把「想同組」且都在名單內的人連起來，連在一起的人形成一個「小團體」
      （A 想跟 B、B 想跟 C → A、B、C 是同一個小團體）
   2. 小團體人數超過每組上限時，盡量照「互相填對方」的關係拆開
   3. 先放大的小團體，再放小的，每次放進目前空位最多、而且放得下的那一組，讓各組人數平均
   ========================================================= */

(function (root) {
  function splitTokens(s) {
    if (Array.isArray(s)) return s.map(x => String(x).trim()).filter(Boolean);
    return String(s || "").split(/[,，、;；\/\s]+/).map(x => x.trim()).filter(Boolean);
  }

  function makeGroups(people, opts = {}) {
    const size = Math.max(2, opts.groupSize || 4);
    const notes = [];
    const n = people.length;
    if (!n) return { groups: [], notes };

    // 1. 用學號或姓名找人
    const byKey = new Map();
    const dupNames = new Set();
    people.forEach((p, i) => {
      if (p.id) byKey.set(String(p.id).trim().toUpperCase(), i);
      const nm = String(p.name || "").trim();
      if (nm) {
        if (byKey.has(nm) && byKey.get(nm) !== i) dupNames.add(nm);
        byKey.set(nm, i);
      }
    });
    dupNames.forEach(nm => notes.push(`名單裡有兩個以上「${nm}」，用姓名填寫會分不清楚，建議改填學號`));

    // 2. 建立想同組的關係（只算同場次名單內的人）
    const wants = people.map(() => new Set());
    people.forEach((p, i) => {
      splitTokens(p.friends).forEach(tok => {
        const key = byKey.has(tok.toUpperCase()) ? tok.toUpperCase() : tok;
        const j = byKey.get(key);
        if (j === undefined) notes.push(`${p.name}：想同組的「${tok}」不在這個場次的名單內`);
        else if (j !== i && !dupNames.has(tok)) wants[i].add(j);
      });
    });
    const weight = (a, b) => (wants[a].has(b) ? 1 : 0) + (wants[b].has(a) ? 1 : 0); // 2 = 互相填
    const adj = people.map(() => new Set());
    wants.forEach((s, i) => s.forEach(j => { adj[i].add(j); adj[j].add(i); }));

    // 3. 找出小團體（連通的人）
    const seen = new Array(n).fill(false);
    let clusters = [];
    for (let i = 0; i < n; i++) {
      if (seen[i]) continue;
      const comp = [], stack = [i];
      seen[i] = true;
      while (stack.length) {
        const v = stack.pop();
        comp.push(v);
        adj[v].forEach(u => { if (!seen[u]) { seen[u] = true; stack.push(u); } });
      }
      clusters.push(comp);
    }

    // 4. 太大的小團體拆開：從關係最多的人開始，一直加入跟目前這群關係最強的人
    function splitCluster(comp, limit) {
      const left = new Set(comp), parts = [];
      while (left.size) {
        let start = null, best = -1;
        left.forEach(v => { let d = 0; adj[v].forEach(u => { if (left.has(u)) d++; }); if (d > best) { best = d; start = v; } });
        const part = [start];
        left.delete(start);
        while (part.length < limit && left.size) {
          let pick = null, score = 0;
          left.forEach(v => { let s = 0; part.forEach(u => s += weight(u, v)); if (s > score) { score = s; pick = v; } });
          if (pick === null) break; // 剩下的人跟這群沒有關係
          part.push(pick);
          left.delete(pick);
        }
        parts.push(part);
      }
      return parts;
    }
    clusters = clusters.flatMap(c => (c.length > size ? splitCluster(c, size) : [c]));

    // 5. 分配到各組
    const groupCount = Math.ceil(n / size);
    const groups = Array.from({ length: groupCount }, () => []);
    clusters.sort((a, b) => b.length - a.length);
    const queue = [...clusters];
    while (queue.length) {
      const c = queue.shift();
      let target = null;
      groups.forEach(g => { if (g.length + c.length <= size && (!target || g.length < target.length)) target = g; });
      if (target) { target.push(...c); continue; }
      // 放不下（每組剩下的空位都太小）→ 拆成剛好塞得進最大空位的大小
      const room = Math.max(...groups.map(g => size - g.length));
      if (room <= 0) { groups.push([...c]); continue; }
      const parts = splitCluster(c, room);
      queue.unshift(...parts.sort((a, b) => b.length - a.length));
    }

    // 6. 檢查哪些「想同組」沒有排在一起
    const groupOf = new Array(n);
    groups.forEach((g, gi) => g.forEach(i => groupOf[i] = gi));
    wants.forEach((s, i) => s.forEach(j => {
      if (groupOf[i] !== groupOf[j]) notes.push(`${people[i].name} 想跟 ${people[j].name} 同組，但因為人數上限被分開了`);
    }));

    return { groups: groups.filter(g => g.length).map(g => g.map(i => people[i])), notes };
  }

  /* 把報名資料依場次分開，再各自分組
     rows: [{ session: "12/1 (一)", id, name, friends }] */
  function makeGroupsBySession(rows, opts) {
    const bySession = new Map();
    rows.forEach(r => {
      const k = r.session || "（未填場次）";
      if (!bySession.has(k)) bySession.set(k, []);
      bySession.get(k).push(r);
    });
    return [...bySession].map(([session, people]) => ({ session, ...makeGroups(people, opts) }));
  }

  const api = { makeGroups, makeGroupsBySession, splitTokens };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Grouping = api;
})(typeof window !== "undefined" ? window : globalThis);
