"use strict";
const $ = id => document.getElementById(id);
const model = globalThis.DRAFT_MODEL;
const hero = new Map(HEROES.map(h => [h.id, h]));
const names = {allies: "队友", enemies: "对手", bans: "禁用"};
const roleNames = ["大哥", "中单", "劣势路", "软辅", "硬辅"];
const version = "7.42+";
const pct = p => (100 * p).toFixed(1) + "%";
const date = iso => new Date(iso).toLocaleDateString("zh-CN", { timeZone: "Asia/Shanghai" });
const empty = () => ({position: null, allies: [], enemies: [], bans: []});
let state = empty();
let target;
const option = (label, value) => new Option(label, value);
function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}
function button(text, action, className, label) {
  const btn = el("button", text, className);
  btn.onclick = action;
  if (label) btn.setAttribute("aria-label", label);
  return btn;
}
function row(...children) {
  const div = el("div", null, "row");
  div.append(...children);
  return div;
}
function renderGroup(key) {
  const group = $(key);
  const list = state[key];
  const title = el("h3", names[key]);
  const limit = key === "allies" ? 4 : key === "enemies" ? 5 : HEROES.length - 1;
  title.append(el("small", key === "bans" ? String(list.length) : list.length + " / " + limit));
  const head = row(title);
  if (list.length < limit) head.append(button("＋ " + names[key], () => openPicker(key), "add"));
  group.replaceChildren(head);
  list.forEach((pick, i) => {
    const id = key === "bans" ? pick : pick.id;
    const name = hero.get(id).name;
    const div = el("div", null, "pick");
    div.append(button(name, () => openPicker(key, i), "name", "更换" + names[key] + name));
    if (key !== "bans") {
      const select = el("select");
      select.setAttribute("aria-label", name + "的位置");
      select.add(option("位置未知", ""));
      for (let p = 1; p <= 5; p++) {
        const o = option(p + " 号位", p);
        o.disabled = (key === "allies" && state.position === p)
          || list.some((other, j) => i !== j && other.position === p);
        select.add(o);
      }
      select.value = pick.position ?? "";
      select.onchange = () => {
        pick.position = select.value === "" ? null : Number(select.value);
        render();
      };
      div.append(select);
    }
    div.append(button("✕", () => { list.splice(i, 1); render(); }, "remove", "移除" + name));
    group.append(div);
  });
}
function renderResult(item, index) {
  const card = el("details", null, "result");
  const top = el("summary");
  const title = el("div", hero.get(item.id).name, "hero");
  title.append(el("span", state.position + " 号位 · " + item.count + " 场 · " + item.wins + " 胜"));
  const score = el("div", pct(item.estimate), "score");
  score.append(el("span", "估算胜率"));
  top.append(el("span", String(index + 1).padStart(2, "0"), "rank"), title, score);
  const info = el("div", null, "evidence");
  info.append(row(el("span", "位置基础估计"), el("span", pct(item.baseline))));
  for (const e of item.evidence) {
    const label = (e.ally ? "搭配 " : "对阵 ") + hero.get(e.id).name + (e.position ? " · " + e.position + " 号位" : " · 可用位置");
    info.append(row(el("span", label), el("span", e.count ? e.count + " 场 " + e.wins + " 胜" : "无样本")));
  }
  if (item.evidence.length && !item.evidence.some(e => e.count))
    info.append(el("p", "这些组合暂无记录，沿用位置基础估计。"));
  card.append(top, info);
  return card;
}
function render() {
  $("positions").replaceChildren(...roleNames.map((label, i) => {
    const p = i + 1;
    const btn = button(null, () => {
      state.position = p;
      render();
    }, "", "我打 " + p + " 号位");
    btn.append(el("b", p), el("span", label));
    btn.setAttribute("aria-pressed", state.position === p);
    btn.disabled = state.allies.some(other => other.position === p);
    if (btn.disabled) btn.title = "队友已选该位置，请先更改队友位置";
    return btn;
  }));
  Object.keys(names).forEach(renderGroup);
  const data = model.versions[version];
  const range = [...new Set([date(data.from), date(data.to)])].join(" – ");
  $("source").replaceChildren(el("strong", "7.42 + 7.42a · " + data.count.toLocaleString("zh-CN") + " 场"),
    "　" + range + "　未校准估计，仅供排序");
  $("coverage").textContent = "全库去重 " + model.unique + " 场，排除早于 7.42 的 " + model.excluded +
    " 场。当前要求该位置至少 " + Math.max(5, Math.min(60, Math.ceil(data.count / 75))) +
    " 场，且占该英雄出场的 5% 以上。";
  $("status").textContent = state.position ? state.position + " 号位 · 点击查看依据" : "等待选位";
  const results = $("results");
  const showEmpty = (title, caption) => {
    const div = el("div", null, "empty");
    div.append(el("b", title), caption);
    results.replaceChildren(div);
  };
  if (!state.position) return showEmpty("这局打几号位？", "选好位置就能看推荐，随时补充双方阵容。");
  try {
    const picks = Draft.recommend({...state, version});
    if (!picks.length) return showEmpty("本位置缺少合格样本", "请检查已选和禁用名单。");
    results.replaceChildren(...picks.map(renderResult));
  } catch (e) {
    showEmpty(e.message, "请检查阵容。");
  }
}
function openPicker(key, index = null) {
  target = {key, index};
  $("pickerTitle").textContent = (index === null ? "添加" : "更换") + names[key];
  $("query").value = "";
  filterHeroes();
  $("picker").showModal();
  $("query").focus();
}
function selectHero(id) {
  const {key, index} = target;
  const list = state[key];
  const pick = key === "bans" ? id : {id, position: list[index]?.position ?? null};
  if (index === null) list.push(pick);
  else list[index] = pick;
  $("picker").close();
  render();
}
const clean = str => str.toLowerCase().replace(/[\s.'’_-]/g, "");
const catalog = HEROES.map(h => ({...h, tokens: [h.name, h.en, ...h.aliases].map(clean)}))
  .sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
function filterHeroes() {
  const occupied = new Set([...state.allies, ...state.enemies].map(h => h.id).concat(state.bans));
  const q = clean($("query").value);
  const rank = h => h.tokens.some(t => t === q) ? 0 : h.tokens.some(t => t.startsWith(q)) ? 1 : 2;
  const matches = catalog.filter(h => !occupied.has(h.id) && h.tokens.some(t => t.includes(q)))
    .sort((a, b) => rank(a) - rank(b));
  $("catalog").replaceChildren(...matches.map(h => {
    const b = button(h.name, () => selectHero(h.id));
    b.title = h.en;
    return b;
  }));
  if (!matches.length) $("catalog").append(el("p", "没有匹配的可选英雄。已选或禁用的英雄已隐藏。"));
  $("catalog").scrollTop = 0;
}
$("query").oninput = filterHeroes;
$("query").onkeydown = e => {
  if (e.key === "Enter" && !e.isComposing && clean(e.target.value)) {
    e.preventDefault();
    $("catalog").querySelector("button")?.click();
  }
};
$("close").onclick = () => $("picker").close();
$("picker").onclick = e => {
  if (e.target === $("picker")) {
    const box = e.currentTarget.getBoundingClientRect();
    if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom)
      $("picker").close();
  }
};
$("reset").onclick = () => { state = empty(); render(); };
if (model?.versions?.[version]) {
  render();
} else {
  $("source").textContent = "未载入 7.42 系列统计。请检查 web/model.js 或重新生成数据。";
  $("reset").disabled = true;
}
