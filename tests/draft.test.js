const test = require("node:test");
const assert = require("node:assert/strict");
require("../web/heroes.js");
require("../web/model.js");
const {recommend, rankAll} = require("../web/recommend.js");

test("all model IDs have names and results only include eligible heroes", () => {
  assert.deepEqual(Object.keys(DRAFT_MODEL.versions), ["7.42+"]);
  const current = DRAFT_MODEL.versions["7.42+"];
  assert.ok(Date.parse(current.from) >= Date.parse(DRAFT_MODEL.cutoff));
  assert.equal(current.count + DRAFT_MODEL.excluded, DRAFT_MODEL.unique);
  assert.throws(() => recommend({position:3, version:"7.41"}));
  const ids = new Set(HEROES.map(h => h.id));
  assert.equal(ids.size, HEROES.length);
  for (const [version, data] of Object.entries(DRAFT_MODEL.versions)) {
    Object.keys(data.roles).forEach(id => assert.ok(ids.has(Number(id)), id));
    for (let position = 1; position <= 5; position++) {
      const input = {position, version};
      const results = recommend(input);
      assert.equal(results.length, 5);
      assert.deepEqual(results, rankAll(input).slice(0, 5));
      assert.equal(new Set(results.map(r => r.id)).size, 5);
      results.forEach((r, i) => {
        assert.ok(!i || results[i-1].estimate >= r.estimate);
        assert.ok(r.estimate > 0 && r.estimate < 1);
        assert.equal(r.count, data.roles[r.id][position][0]);
      });
      const [a, b, c] = results.map(r => r.id);
      const filtered = recommend({...input, allies:[{id:a}], enemies:[{id:b}], bans:[c]});
      assert.equal(filtered.length, 5);
      assert.ok(filtered.every(r => ![a,b,c].includes(r.id)));
    }
  }
});

test("reject contradictory and malformed drafts", () => {
  for (const bad of [
    {position:null}, {position:0}, {position:6}, {position:"1"}, {allies:[{id:1,position:3}]},
    {allies:[{id:1},{id:2},{id:3},{id:4},{id:5}]}, {enemies:[1,2,3,4,5,6].map(id=>({id}))},
    {allies:[{id:1}], enemies:[{id:1}]}, {enemies:[{id:1}], bans:[1]},
    {enemies:[{id:2,position:2},{id:1,position:2}]}, {enemies:[{id:2,position:0}]},
    {version:"unknown"}, {allies:[{id:-1}]}, {bans:[1,1]}, {allies:null},
  ]) assert.throws(() => recommend({position:3, ...bad}));
  assert.throws(() => recommend({}));
});

test("unknown positions aggregate only feasible roles; full hints work across teams", () => {
  const input = {position:3, allies:[{id:1,position:1},{id:3}],
    enemies:[{id:2,position:1},{id:26,position:null}]};
  const stats = DRAFT_MODEL.versions[Object.keys(DRAFT_MODEL.versions).sort().at(-1)];
  const results = rankAll(input);
  assert.deepEqual(results,rankAll({...input,enemies:[...input.enemies].reverse()}));
  const forced = rankAll({...input, enemies:[...input.enemies, {id:7,position:2},
    {id:8,position:3}, {id:9,position:4}]});
  const fixed = rankAll({...input, enemies:[input.enemies[0],{id:26,position:5},
    {id:7,position:2},{id:8,position:3},{id:9,position:4}]});
  assert.deepEqual(forced.map(r=>[r.id,r.estimate]),fixed.map(r=>[r.id,r.estimate]));
  for (const r of results) {
    const [, , allies, enemies] = stats.roles[r.id][3];
    for (const [id, feasible, context] of [[3,[2,4,5],allies],[26,[2,3,4,5],enemies]]) {
      const evidence = r.evidence.find(e=>e.id===id);
      assert.equal(evidence.count,feasible.reduce((n,p)=>n+(context[10*id+p]?.[0]||0),0));
    }
  }
  const known = rankAll({...input, enemies:[{id:2,position:1},{id:26,position:5}]});
  assert.ok(results.some(r => known.find(k=>k.id===r.id).estimate !== r.estimate));
  assert.ok(results.some(r => r.estimate !== r.baseline));
});

test("published aggregate and temporal report share their inputs and scorer", () => {
  const report = require("../docs/draft-evaluation.json");
  const {readFileSync} = require("node:fs");
  const {createHash} = require("node:crypto");
  const {resolve} = require("node:path");
  assert.deepEqual(DRAFT_MODEL.inputs, report.input_sha256);
  assert.equal(DRAFT_MODEL.cutoff, report.start_7_42_inclusive);
  assert.equal(DRAFT_MODEL.excluded, report.excluded_before_7_42);
  assert.equal(DRAFT_MODEL.unique, report.unique);
  const data = DRAFT_MODEL.versions["7.42+"];
  assert.equal(data.count, report.eligible);
  const result = report.versions["7.42+"];
  assert.equal(data.from, result.train.first);
  assert.equal(data.to, result.test.last);
  assert.equal(data.count, result.train.matches + result.test.matches);
  assert.ok(Date.parse(result.train.last) < Date.parse(result.test.first));
  for (const file of ["scripts/build_draft.py", "scripts/evaluate_draft.py",
      "scripts/evaluate_draft.js", "web/recommend.js", "web/heroes.js"]) {
    const hash = report.code_sha256[file];
    const contents = readFileSync(resolve(__dirname, "..", file));
    assert.equal(createHash("sha256").update(contents).digest("hex"), hash, file);
  }
  for (let pos = 1; pos <= 5; ++pos) {
    let total = 0, wins = 0;
    for (const roles of Object.values(data.roles)) {
      if (roles[pos]) {
        total += roles[pos][0];
        wins += roles[pos][1];
      }
    }
    assert.equal(total, data.count * 2);
    assert.equal(wins, data.count);
  }
});
