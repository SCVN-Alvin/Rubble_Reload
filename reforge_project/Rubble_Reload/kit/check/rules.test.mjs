// rules.test.mjs — the reference's rules played by the project's bot (S8 gap 3, D-122): each rule of
// references/study/rules.json checked on the packed file in a fresh page by the bot's function of the same id; a rule
// the bot has no function for is "not checked yet", a bot that throws or times out is a failure with its reason.
// usage: node --test kit/check/rules.test.mjs
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

// every temp folder this file makes is removed when its tests end (tests clean up this Mac, D-146)
const made = [];
const mkTemp = (prefix) => { const d = fs.mkdtempSync(prefix); made.push(d); return d; };
after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });

const CHECK = path.join(import.meta.dirname, "rules.mjs");
// a tiny "game": money, a price, a bed of 12
const PAGE = `<!doctype html><script>
let n = 0; const s = { money: 0, bed: 0, unlocked: false };
window.pk = { frames: () => n, game: { state: () => ({ ...s }), sell: (k) => { s.money += 5 * k; }, fill: (k) => { s.bed = Math.min(12, s.bed + k); }, pay: () => { if (s.money >= 20) { s.unlocked = true; s.money -= 20; } } } };
(function f() { n++; requestAnimationFrame(f); })();
</script>`;
const RULES = { rules: [
  { id: "unlock-20", rule: "The unlock pad opens at $20", source: "001's Luna field _Unlock_Price = 20", expect: "after selling 4 silver ores the pad is paid and opens" },
  { id: "bed-12", rule: "The bed holds 12 ores", source: "001's MAX at 12 (playable001 @ bf94ef9)", expect: "filling 20 leaves 12 in the bed" },
  { id: "silver-5", rule: "Silver sells for $5", source: "001's price sign", expect: "one silver sold gives $5" },
] };
const BOT = `// the project's bot: one function per rule id, given the page
export default {
  "unlock-20": async (g) => { await g.eval("pk.game.sell(4)"); await g.eval("pk.game.pay()"); const s = await g.eval("pk.game.state()"); return { ok: s.unlocked, observed: "unlocked " + s.unlocked + ", $" + s.money + " left" }; },
  "bed-12": async (g) => { await g.eval("pk.game.fill(20)"); const s = await g.eval("pk.game.state()"); return { ok: s.bed === 13, observed: "bed " + s.bed }; },
};
`;

test("each rule played in its own page: a pass, a fail with what was seen, and one not checked yet", () => {
  const dir = mkTemp(path.join(os.tmpdir(), "pk-rules-"));
  fs.writeFileSync(path.join(dir, "index.html"), PAGE);
  fs.writeFileSync(path.join(dir, "rules.json"), JSON.stringify(RULES));
  fs.writeFileSync(path.join(dir, "rules-bot.mjs"), BOT);
  const r = spawnSync(process.execPath, [CHECK, path.join(dir, "index.html"), path.join(dir, "rules.json"), path.join(dir, "rules-bot.mjs"), path.join(dir, "out.json")], { encoding: "utf8", timeout: 120000 });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const out = JSON.parse(fs.readFileSync(path.join(dir, "out.json"), "utf8"));
  const by = Object.fromEntries(out.results.map((x) => [x.id, x]));
  assert.equal(by["unlock-20"].status, "pass");
  assert.match(by["unlock-20"].observed, /unlocked true, \$0 left/);
  assert.equal(by["bed-12"].status, "fail");
  assert.equal(by["bed-12"].observed, "bed 12");
  assert.equal(by["silver-5"].status, "not-checked");
  assert.equal(by["silver-5"].rule, "Silver sells for $5");
  assert.deepEqual(out.counts, { pass: 1, fail: 1, notChecked: 1 });
});

test("a bot that throws or never answers fails that rule with the reason; the others still run", () => {
  const dir = mkTemp(path.join(os.tmpdir(), "pk-rules-"));
  fs.writeFileSync(path.join(dir, "index.html"), PAGE);
  fs.writeFileSync(path.join(dir, "rules.json"), JSON.stringify(RULES));
  fs.writeFileSync(path.join(dir, "rules-bot.mjs"), `export default {
    "unlock-20": async () => { throw new Error("pad not found"); },
    "bed-12": async () => new Promise(() => {}),
    "silver-5": async (g) => { await g.eval("pk.game.sell(1)"); const s = await g.eval("pk.game.state()"); return { ok: s.money === 5, observed: "$" + s.money }; },
  };`);
  const r = spawnSync(process.execPath, [CHECK, path.join(dir, "index.html"), path.join(dir, "rules.json"), path.join(dir, "rules-bot.mjs"), path.join(dir, "out.json"), "--rule-timeout", "3"], { encoding: "utf8", timeout: 120000 });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const by = Object.fromEntries(JSON.parse(fs.readFileSync(path.join(dir, "out.json"), "utf8")).results.map((x) => [x.id, x]));
  assert.equal(by["unlock-20"].status, "fail"); assert.match(by["unlock-20"].observed, /pad not found/);
  assert.equal(by["bed-12"].status, "fail"); assert.match(by["bed-12"].observed, /no answer within 3 s/);
  assert.equal(by["silver-5"].status, "pass");
});

// D-183 B5: the brief's own rules (tools/brief-rules.json, each with its line) played beside the reference's; a sheet
// that is not there yet is skipped
test("the reference's and the brief's sheets together; a brief rule keeps its line; a missing sheet is skipped", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pk-rules-"));
  fs.writeFileSync(path.join(dir, "index.html"), PAGE);
  fs.writeFileSync(path.join(dir, "rules.json"), JSON.stringify({ rules: [RULES.rules[0]] }));
  fs.writeFileSync(path.join(dir, "brief-rules.json"), JSON.stringify({ rules: [{ id: "brief-silver", line: "L09", rule: "Silver sells for $5", expect: "one sold gives $5" }] }));
  fs.writeFileSync(path.join(dir, "rules-bot.mjs"), BOT.replace("export default {", `export default {\n  "brief-silver": async (g) => { await g.eval("pk.game.sell(1)"); const s = await g.eval("pk.game.state()"); return { ok: s.money === 5, observed: "$" + s.money }; },`));
  const sheets = [path.join(dir, "rules.json"), path.join(dir, "brief-rules.json"), path.join(dir, "none.json")].join(",");
  const r = spawnSync(process.execPath, [CHECK, path.join(dir, "index.html"), sheets, path.join(dir, "rules-bot.mjs"), path.join(dir, "out.json")], { encoding: "utf8", timeout: 120000 });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const out = JSON.parse(fs.readFileSync(path.join(dir, "out.json"), "utf8"));
  assert.deepEqual(out.results.map((x) => [x.id, x.status, x.line ?? null]), [["unlock-20", "pass", null], ["brief-silver", "pass", "L09"]]);
  fs.rmSync(dir, { recursive: true, force: true });
});

// audit 2026-11-19 finding 16: a broken sheet was dropped while the other ran, a rule id in both sheets played the same
// check twice, and no sheet at all passed
test("refuses a sheet that does not read, a rule id in two sheets, and no sheet at all, before any page opens", () => {
  const dir = mkTemp(path.join(os.tmpdir(), "pk-rules-"));
  fs.writeFileSync(path.join(dir, "index.html"), PAGE);
  fs.writeFileSync(path.join(dir, "rules.json"), JSON.stringify({ rules: [RULES.rules[0]] }));
  fs.writeFileSync(path.join(dir, "rules-bot.mjs"), BOT);
  const play = (sheets) => spawnSync(process.execPath, [CHECK, path.join(dir, "index.html"), sheets, path.join(dir, "rules-bot.mjs"), path.join(dir, "out.json")], { encoding: "utf8", timeout: 60000 });
  fs.writeFileSync(path.join(dir, "broken.json"), "{ not json");
  let r = play([path.join(dir, "rules.json"), path.join(dir, "broken.json")].join(","));
  assert.equal(r.status, 2); assert.match(r.stderr, /broken\.json is not a rules sheet/);
  fs.writeFileSync(path.join(dir, "twice.json"), JSON.stringify({ rules: [{ ...RULES.rules[0], expect: "a different value" }] }));
  r = play([path.join(dir, "rules.json"), path.join(dir, "twice.json")].join(","));
  assert.equal(r.status, 2); assert.match(r.stderr, /the rule id "unlock-20" is in .*rules\.json and .*twice\.json/);
  r = play(path.join(dir, "none.json"));
  assert.equal(r.status, 2); assert.match(r.stderr, /no rules sheet found/);
  assert.equal(fs.existsSync(path.join(dir, "out.json")), false);
});

// D-217: the Studio plays the rules three at a time, each worker a Chrome of its own; the results keep the sheets' order,
// and a slow rule holds up only its own worker
test("--workers shares the rules out: the same results in the sheets' order, slow rules side by side", () => {
  const dir = mkTemp(path.join(os.tmpdir(), "pk-rules-"));
  fs.writeFileSync(path.join(dir, "index.html"), PAGE);
  const ids = ["a", "b", "c", "d", "e", "f"];
  fs.writeFileSync(path.join(dir, "rules.json"), JSON.stringify({ rules: [...ids.map((id) => ({ id, rule: `rule ${id}` })), { id: "none", rule: "no check yet" }] }));
  // each check says when it started and ended (the bot runs in rules.mjs's own process: one clock for all workers)
  fs.writeFileSync(path.join(dir, "rules-bot.mjs"), `export default {\n${ids.map((id) => `  "${id}": async (g) => { const t = Date.now(); await g.sleep(1500); return { ok: ${id !== "c"}, observed: t + "-" + Date.now() }; },`).join("\n")}\n};\n`);
  const r = spawnSync(process.execPath, [CHECK, path.join(dir, "index.html"), path.join(dir, "rules.json"), path.join(dir, "rules-bot.mjs"), path.join(dir, "out.json"), "--workers", "3"], { encoding: "utf8", timeout: 120000 });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const out = JSON.parse(fs.readFileSync(path.join(dir, "out.json"), "utf8"));
  assert.deepEqual(out.results.map((x) => [x.id, x.status]), [["a", "pass"], ["b", "pass"], ["c", "fail"], ["d", "pass"], ["e", "pass"], ["f", "pass"], ["none", "not-checked"]]);
  assert.deepEqual(out.counts, { pass: 5, fail: 1, notChecked: 1 });
  // played side by side: at the busiest moment three checks were under way, never more
  const spans = out.results.slice(0, 6).map((x) => x.observed.split("-").map(Number));
  const busiest = Math.max(...spans.map(([s0]) => spans.filter(([s, e]) => s <= s0 && s0 < e).length));
  assert.equal(busiest, 3, JSON.stringify(spans));
});
