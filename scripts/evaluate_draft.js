// Called by evaluate_draft.py. Use the UI ranker and only training-side statistics.
"use strict";
const fs = require("node:fs");
const assert = require("node:assert/strict");
require("../web/heroes.js");
const {rankAll} = require("../web/recommend.js");
const {version, stats, test} = JSON.parse(fs.readFileSync(0, "utf8"));
const model = {versions: {[version]: stats}};
const modes = ["fair_coin", "role_only", "unknown", "mixed", "known"];

function accumulator() {
  return {
    views: 0, five_available: 0, eligible_picks: 0,
    metrics: Object.fromEntries(modes.map(m => [m, {brier: 0, log_loss: 0}])),
    top5_matches_choice: {role_only: 0, unknown: 0, mixed: 0, known: 0}
  };
}
const overall = accumulator();
const by_position = Object.fromEntries([1, 2, 3, 4, 5].map(p => [p, accumulator()]));

function chooseTwo(team, skip, seed) {
  const available = team.map((id, i) => ({id, position: i + 1})).filter(h => h.id !== skip);
  const a = available.splice(seed % available.length, 1)[0];
  return [a, available[Math.floor(seed / (available.length + 1)) % available.length]];
}

function observe(row, side, opposite, position, seed) {
  const id = row[side][position - 1];
  const won = Number(row.radiant_win === (side === "radiant"));
  const allies = chooseTwo(row[side], id, seed);
  const enemies = chooseTwo(row[opposite], id, seed * 7 + 11);
  const totals = [overall, by_position[position]];
  const scores = {fair_coin: 0.5};
  let eligible, five = true;
  for (let visible = 0; visible <= 2; ++visible) {
    const mode = ["unknown", "mixed", "known"][visible];
    const mask = (h, i) => i < visible ? h : {id: h.id};
    const ranked = rankAll({position, version, allies: allies.map(mask),
      enemies: enemies.map(mask)}, model);
    const selected = ranked.find(x => x.id === id);
    if (!visible) {
      eligible = Boolean(selected);
      // Preserve exclusions, thresholds and tie-breaking for the baseline.
      const baseline = ranked.slice().sort((a, b) =>
        b.baseline - a.baseline || b.count - a.count || a.id - b.id);
      if (baseline.slice(0, 5).some(x => x.id === id))
        for (const out of totals) out.top5_matches_choice.role_only++;
      if (eligible) scores.role_only = selected.baseline;
    }
    assert.equal(Boolean(selected), eligible, "Eligibility changed between masks");
    if (ranked.length < 5) five = false;
    if (ranked.slice(0, 5).some(x => x.id === id))
      for (const out of totals) out.top5_matches_choice[mode]++;
    if (eligible) scores[mode] = selected.estimate;
  }
  for (const out of totals) {
    out.views++;
    if (five) out.five_available++;
    if (!eligible) continue;
    out.eligible_picks++;
    for (const mode of modes) {
      const p = scores[mode];
      assert(p > 0 && p < 1, "Invalid win probability");
      out.metrics[mode].brier += (p - won) ** 2;
      out.metrics[mode].log_loss -= Math.log(won ? p : 1 - p);
    }
  }
}
for (const [index, row] of test.entries()) {
  for (let p = 1; p <= 5; ++p) {
    // Deterministic rotation based on time order and position, independent of wins.
    observe(row, "radiant", "dire", p, index + 13 * p);
    observe(row, "dire", "radiant", p, index + 13 * p + 31);
  }
}
for (const out of [overall, ...Object.values(by_position)]) {
  for (const losses of Object.values(out.metrics)) {
    for (const key of Object.keys(losses))
      losses[key] = out.eligible_picks ? +(losses[key] / out.eligible_picks).toFixed(8) : null;
  }
}
process.stdout.write(JSON.stringify({overall, by_position}));
