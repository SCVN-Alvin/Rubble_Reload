// rules.mjs — the reference's rules played by the project's own bot (S8 gap 3, D-122). M0 writes the reference's rules
// as checks (references/study/rules.json, the reference-study Skill): { rules: [{ id, rule, source, expect }] }. Each
// build milestone writes or extends tools/rules-bot.mjs: `export default { "<rule id>": async (g) => ({ ok, observed }) }`,
// one function per rule it can play so far. Here every rule is played in a fresh page of the packed file once the game
// draws, with `g`:
//   g.eval(expr)            an expression in the page (the kit's test handle `pk`: pk.goTo, pk.push, pk.advance, pk.game…)
//   g.sleep(ms)             wait
//   g.until(expr, ms)       wait until the expression is true (throws "timed out" after ms)
// A rule with no function is "not-checked"; one that throws or does not answer within --rule-timeout is a "fail" with the
// reason. Writes <out.json>: { results: [{ id, rule, source, expect, status, observed }], counts }. Exits 0 when it ran.
// Several sheets (D-183 B5, 2026-11-19): the reference's and the brief's, comma-separated; a sheet named but missing is
// skipped, but at least one must be there, every one there must read as a sheet, and no rule id may be in two (audit
// 2026-11-19 finding 16: a broken sheet was dropped and a doubled id played the same check twice). Exits 2 when not.
// --workers N (D-217): the rules shared out over N Chromes of their own, each rule still in a fresh page; the results keep
// the sheets' order. The Studio passes 3 (27 rules took 144 s one after another on Bulldozer Master 015).
// usage: node rules.mjs <index.html | url> <rules.json[,brief-rules.json]> <rules-bot.mjs> <out.json> [--rule-timeout S] [--device W,H] [--workers N]
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { launchChrome, waitForGame } from "../capture/cdp.mjs";

const argv = process.argv.slice(2);
const flag = (name, dflt) => { const i = argv.indexOf(name); if (i < 0) return dflt; const v = argv[i + 1]; argv.splice(i, 2); return v; };
const ruleTimeout = Number(flag("--rule-timeout", "60"));
const [dw, dh] = flag("--device", "375,812").split(",").map(Number);
const workers = Math.max(1, Math.min(8, Math.floor(Number(flag("--workers", "1")) || 1)));
const [target, rulesFile, botFile, outFile] = argv;
if (!target || !rulesFile || !botFile || !outFile) { console.error("usage: node rules.mjs <index.html | url> <rules.json> <rules-bot.mjs> <out.json> [--rule-timeout S] [--device W,H]"); process.exit(2); }
const url = /^[a-z]+:\/\//i.test(target) ? target : pathToFileURL(path.resolve(target)).href;
// several sheets, comma-separated (D-183 B5: the reference's and the brief's, tools/brief-rules.json); a missing one is skipped
const stop = (why) => { console.error(`rules: ${why}`); process.exit(2); };
const sheets = rulesFile.split(",").map((f) => f.trim()).filter(Boolean).filter((f) => fs.existsSync(f));
if (!sheets.length) stop(`no rules sheet found: ${rulesFile}`);
const rules = [], from = new Map();
for (const f of sheets) {
  let list;
  try { list = JSON.parse(fs.readFileSync(f, "utf8")).rules; } catch (e) { stop(`${f} is not a rules sheet: ${e.message}`); }
  if (!Array.isArray(list)) stop(`${f} is not a rules sheet: it has no "rules" list`);
  for (const r of list) {
    if (!r || typeof r.id !== "string" || !r.id) stop(`${f}: a rule has no id`);
    if (from.has(r.id)) stop(`the rule id "${r.id}" is in ${from.get(r.id)} and ${f}: give each rule its own id`);
    from.set(r.id, f); rules.push(r);
  }
}
const bot = (await import(pathToFileURL(path.resolve(botFile)).href + `?t=${Date.now()}`)).default ?? {};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** one rule in a fresh page of `chrome`: its result */
async function playOne(chrome, r) {
  // D-183 B5: a rule from the brief keeps the line it checks
  const base = { id: r.id, rule: r.rule, source: r.source ?? null, expect: r.expect ?? null, ...(r.line ? { line: r.line } : {}) };
  const play = bot[r.id];
  if (typeof play !== "function") return { ...base, status: "not-checked", observed: "the bot has no check for this rule yet" };
  // a page that will not open fails this rule only (the review of D-217, finding 10: it sank the whole run)
  let p;
  try { p = await chrome.page(); } catch (e) { return { ...base, status: "fail", observed: `the page did not open: ${String(e?.message ?? e).slice(0, 200)}` }; }
  try {
    await p.send("Runtime.enable");
    await p.send("Emulation.setDeviceMetricsOverride", { width: dw, height: dh, deviceScaleFactor: 1, mobile: true });
    await p.send("Page.navigate", { url });
    if ((await waitForGame(p)) === null) return { ...base, status: "fail", observed: "the game did not start" };
    const g = {
      eval: (expr) => p.evaluate(expr),
      sleep,
      until: async (expr, ms = 10000) => { for (let t = 0; t < ms; t += 100) { if (await p.evaluate(`!!(${expr})`)) return true; await sleep(100); } throw new Error(`timed out waiting for ${expr}`); },
    };
    const v = await Promise.race([Promise.resolve().then(() => play(g)), sleep(ruleTimeout * 1000).then(() => ({ timeout: true }))]);
    if (v?.timeout) return { ...base, status: "fail", observed: `no answer within ${ruleTimeout} s` };
    return { ...base, status: v?.ok ? "pass" : "fail", observed: String(v?.observed ?? "") };
  } catch (e) {
    return { ...base, status: "fail", observed: `the check stopped: ${String(e?.message ?? e).slice(0, 200)}` };
  } finally { await p.close(); }
}

// the rules a bot can play shared out over the workers' Chromes from one queue; the rest need no Chrome
const results = new Array(rules.length);
const playable = rules.map((r, i) => (typeof bot[r.id] === "function" ? i : -1)).filter((i) => i >= 0);
for (const [i, r] of rules.entries()) if (!playable.includes(i)) results[i] = await playOne(null, r);
let next = 0;
const chromes = [];
try {
  await Promise.all(Array.from({ length: Math.min(workers, playable.length) }, async () => {
    const chrome = await launchChrome("rules.mjs");
    chromes.push(chrome);
    while (next < playable.length) { const i = playable[next++]; results[i] = await playOne(chrome, rules[i]); }
  }));
} finally { for (const c of chromes) await c.close(); } // every Chrome gone and its profile removed before the process ends
const counts = { pass: results.filter((x) => x.status === "pass").length, fail: results.filter((x) => x.status === "fail").length, notChecked: results.filter((x) => x.status === "not-checked").length };
fs.mkdirSync(path.dirname(path.resolve(outFile)), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify({ url, at: new Date().toISOString(), results, counts }, null, 2) + "\n");
for (const x of results) console.log(`[rules] ${x.status === "pass" ? "ok  " : x.status === "fail" ? "FAIL" : "—   "} ${x.id}: ${x.rule}${x.status === "pass" ? "" : ` (${x.observed})`}`);
console.log(`[rules] ${counts.pass} pass · ${counts.fail} fail · ${counts.notChecked} not checked yet`);
process.exit(0);
