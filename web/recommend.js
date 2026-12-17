/* Browser and CommonJS share the same scorer. No third-party dependencies. */
(function (root) {
  "use strict";
  const validRole = n => Number.isInteger(n) && n >= 1 && n <= 5;
  const total = records => Object.values(records).reduce(
    ([n, w], row) => [n + row[0], w + row[1]], [0, 0]);

  function normalize(input, heroes) {
    if (!input || !validRole(input.position)) throw Error("请选择自己的位置（1–5 号位）");
    const { position, allies = [], enemies = [], bans = [] } = input;
    const occupied = new Set();
    function claim(id) {
      if (!heroes.has(id)) throw Error("请选择有效的英雄");
      if (occupied.has(id)) throw Error("同一英雄只能选择或禁用一次");
      occupied.add(id);
    }
    function team(rows, ours) {
      if (!Array.isArray(rows) || rows.length > (ours ? 4 : 5))
        throw Error(ours ? "队友最多 4 人" : "对手最多 5 人");
      const roles = new Set(ours ? [position] : []);
      return rows.map(row => {
        claim(row?.id);
        if (row.position != null) {
          if (!validRole(row.position)) throw Error("英雄位置须为 1–5 号位或未知");
          if (roles.has(row.position)) throw Error("同一队的位置不可重复（包含自己）");
          roles.add(row.position);
        }
        return {id: row.id, position: row.position ?? null, ally: ours};
      });
    }
    const context = [...team(allies, true), ...team(enemies, false)];
    if (!Array.isArray(bans)) throw Error("禁用英雄格式错误");
    bans.forEach(claim);
    context.sort((a, b) => a.id - b.id);
    return {position, context, occupied};
  }

  function base(roles, id, pos) {
    const [n, w] = total(roles[id] || {});
    const pooled = (w + 50) / (n + 100);
    if (!pos) return pooled;
    const [count, wins] = roles[id]?.[pos] || [0, 0];
    return (wins + 60 * pooled) / (count + 60);
  }

  function pair(bucket, id, pos, taken) {
    if (pos) return bucket[id * 10 + pos] || [0, 0];
    let n = 0, w = 0;
    for (let r = 1; r <= 5; r++) {
      if (taken.has(r)) continue;
      const row = bucket[id * 10 + r];
      if (row) { n += row[0]; w += row[1]; }
    }
    return [n, w];
  }

  function score(stats, position, context, id) {
    const {roles} = stats;
    const [count, wins, together, against] = roles[id][position];
    const baseline = base(roles, id, position);
    const occupied = {true: new Set([position]), false: new Set()};
    for (const other of context) {
      if (other.position) occupied[other.ally].add(other.position);
    }
    const evidence = context.map(other => {
      const bucket = other.ally ? together : against;
      const [n, w] = pair(bucket, other.id, other.position, occupied[other.ally]);
      const remaining = [1, 2, 3, 4, 5].filter(r => !occupied[other.ally].has(r));
      const implied = other.position ?? (remaining.length === 1 ? remaining[0] : null);
      const otherBase = base(roles, other.id, implied);
      // Shrink head-to-head residuals, discount noisy, correlated pairs.
      const expected = baseline + (other.ally ? 1 : -1) * (otherBase - 0.5);
      const delta = (w - n * Math.max(0, Math.min(1, expected))) / (n + 100);
      return {...other, count: n, wins: w, delta};
    });
    const supported = evidence.filter(e => e.count > 0).length;
    const adjustment = evidence.reduce((sum, e) => sum + e.delta, 0)
      / Math.sqrt(Math.max(1, supported));
    const estimate = Math.max(0.01, Math.min(0.99, baseline + adjustment));
    return {id, count, wins, baseline, estimate, evidence};
  }

  function rankAll(input, model = root.DRAFT_MODEL, catalog = root.HEROES) {
    const heroes = new Set(catalog.map(h => h.id));
    const {position, context, occupied} = normalize(input, heroes);
    const version = input.version ?? Object.keys(model.versions).sort().at(-1);
    if (!Object.hasOwn(model.versions, version)) throw Error("所选版本暂无样本");
    const stats = model.versions[version];
    const minCount = Math.max(5, Math.min(60, Math.ceil(stats.count / 75)));
    return Object.keys(stats.roles).map(Number).filter(id => {
      if (occupied.has(id) || !heroes.has(id)) return false;
      const count = stats.roles[id][position]?.[0] || 0;
      return count >= minCount && count >= 0.05 * total(stats.roles[id])[0];
    }).map(id => score(stats, position, context, id))
      .sort((a, b) => b.estimate - a.estimate || b.count - a.count || a.id - b.id);
  }

  function recommend(...args) { return rankAll(...args).slice(0, 5); }
  const api = {recommend, rankAll, score, normalize};
  if (typeof module !== "undefined") module.exports = api;
  else root.Draft = api;
})(globalThis);
