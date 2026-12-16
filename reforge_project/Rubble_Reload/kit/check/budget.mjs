// budget.mjs — `yarn budget` after `yarn build` in a kit project (lifted from v2's tools/check.mjs, D-038 / D-040): the
// shipped file against its budgets, so an edit that costs size or performance, or leaks editor code, shows before it
// reaches a phone. Reads the project's budget.config.mjs (in the working directory):
//   export default {
//     html: "dist/index.html", limit: 3_500_000, query: "?timeScale=0",
//     views: [{ name: "start" }, { name: "far", setup: "pk.camera.target.set(30, 0, 4)" }],   // setup runs in the page
//     markers: ["__edit/", "edit:"],   // strings only the editor contains: none may be in the shipped game code
//     sentinel: "a string the game code always contains (proves the decode worked)",
//     baseline: "tools/budget-baseline.json",
//   };
// The page exposes `window.pk = { scene, frames(), sleep(ms), shadowMap? }`. Draws per frame are counted per view
// (main pass + shadow pass when pk.shadowMap is given); a view more than 10 % above its baseline is a warning, never a
// failure (2026-11-30, D-222: the AI read FAIL on draws the Studio no longer refuses, and cut what the director approved).
// usage: node budget.mjs [--update] [--json]   (--update writes the current draws as the new baseline; --json prints one
// JSON object instead of the rows, for the Studio's Export: { ok, size, network, editor, draws, notVerified, error? })
import { spawnSync } from "node:child_process";
import { chromeBinary, NO_CHROME } from "../capture/chrome.mjs";
import { packedCode } from "./packed.mjs";
import fs from "node:fs";
import path from "node:path";

const HERE = import.meta.dirname;
const JSON_OUT = process.argv.includes("--json");
const result = { ok: false, size: null, network: null, editor: null, draws: [], notVerified: [], baselineWritten: false };
const done = (code) => { if (JSON_OUT) console.log(JSON.stringify(result)); process.exit(code); };
const failWith = (msg) => { if (JSON_OUT) { result.error = msg; done(1); } console.error(msg); process.exit(1); };
// 2026-11-26 (Miko): a throw anywhere below printed nothing, and the Studio read "the budget was not measured"; now the
// result always comes, with the error in it; set before the playable's config is read (the review, finding 4)
process.on("uncaughtException", (e) => failWith(`budget: ${String(e?.message ?? e).split("\n")[0]}`));
process.on("unhandledRejection", (e) => failWith(`budget: ${String(e?.message ?? e).split("\n")[0]}`));
let cfg = {};
try { cfg = (await import(path.resolve("budget.config.mjs"))).default ?? {}; }
catch (e) { failWith(`budget: budget.config.mjs could not be read: ${String(e?.message ?? e).split("\n")[0]}`); }
const html = path.resolve(cfg.html ?? "dist/index.html");
const baselineFile = path.resolve(cfg.baseline ?? "tools/budget-baseline.json");
const LIMIT = cfg.limit ?? 3_500_000, TOLERANCE = 0.1;
if (!fs.existsSync(html)) failWith(`budget: ${path.relative(process.cwd(), html)} missing (run yarn build)`);

const views = cfg.views ?? [{ name: "start" }];
const EVAL = `(async () => {
  const sc = pk.scene, sm = pk.shadowMap ?? null;
  let pass = "main";
  if (sm) { sm.onBeforeRenderObservable.add(() => (pass = "shadow")); sm.onAfterRenderObservable.add(() => (pass = "main")); }
  // the prototype that owns _draw (Mesh), reached from any mesh (GroundMesh, InstancedMesh's source, …)
  let proto = sc.meshes.find((m) => typeof m._draw === "function");
  while (proto && !Object.prototype.hasOwnProperty.call(proto, "_draw")) proto = Object.getPrototypeOf(proto);
  const out = {};
  if (!proto) { for (const v of ${JSON.stringify(views)}) out[v.name] = { main: 0, shadow: 0 }; }
  else {
    const draw = proto._draw; let c = { main: 0, shadow: 0 };
    proto._draw = function (...a) { c[pass]++; return draw.apply(this, a); };
    for (const v of ${JSON.stringify(views)}) {
      if (v.setup) { try { (0, eval)(v.setup); } catch (e) { throw new Error("the " + v.name + " view's setup (budget.config.mjs): " + (e && e.message || e)); } }
      await pk.sleep(500);
      c = { main: 0, shadow: 0 }; const f0 = pk.frames(); await pk.sleep(1000); const n = Math.max(1, pk.frames() - f0);
      out[v.name] = { main: Math.round(c.main / n), shadow: Math.round(c.shadow / n) };
    }
    proto._draw = draw;
  }
  return JSON.stringify({ views: out, net: performance.getEntriesByType("resource").filter((e) => !/^(blob|data):/.test(e.name)).length });
})()`;
// without a browser the file checks still run (size, editor strings); requests and draws are reported Not Verified and the
// budget does not pass
const browser = chromeBinary();
let res = null;
if (browser) {
  const r = spawnSync("node", [path.join(HERE, "../capture/shot.mjs"), `file://${html}${cfg.query ?? ""}`, "/dev/null", "4000"], { env: { ...process.env, EVAL }, encoding: "utf8" });
  const line = r.stdout.split("\n").find((l) => l.startsWith('"'));
  // the page's own error first, when a script in it threw (a view's setup that no longer fits the game, Chris's V2)
  const threw = /\[eval\] failed in the page: (.*)/.exec(r.stderr ?? "")?.[1];
  if (threw) failWith(`budget: the measuring script failed in the page: ${threw}\n` + r.stdout + r.stderr);
  if (!line) failWith("budget: the page did not answer\n" + r.stdout + r.stderr);
  res = JSON.parse(JSON.parse(line));
}
const size = fs.statSync(html).size;

// the shipped game code, decoded the way the page's boot script does it
const page = fs.readFileSync(html, "utf8");
// read as the boot script reads it (packed.mjs: its size 575e3 is 575000, 2026-11-26)
const { code, error: codeError } = packedCode(page);
const markers = cfg.markers ?? [];
const leaks = markers.filter((m) => code.includes(m) || page.includes(m));

let fail = false;
const row = (name, ok, text) => { if (!JSON_OUT) console.log(`${ok ? "ok  " : "FAIL"}  ${name.padEnd(14)} ${text}`); if (!ok) fail = true; };
result.size = { bytes: size, limit: LIMIT, ok: size <= LIMIT };
row("size", result.size.ok, `${(size / 1e6).toFixed(3)} MB (limit ${(LIMIT / 1e6).toFixed(1)} MB)`);
if (res) { result.network = { requests: res.net, ok: res.net === 0 }; row("network", result.network.ok, `${res.net} requests`); }
const sentinelFound = !!code && (!cfg.sentinel || code.includes(cfg.sentinel));
result.editor = { decoded: !!code, codeBytes: code.length, markers: markers.length, leaks, sentinel: cfg.sentinel ?? null, sentinelFound, ok: sentinelFound && leaks.length === 0 };
if (codeError) result.editor.error = codeError;
row("editor out", result.editor.ok, !code ? (codeError ?? "could not decode pk-code") : leaks.length ? `editor code shipped: ${leaks.join(", ")}` : `0 of ${markers.length} editor strings in ${(code.length / 1e6).toFixed(2)} MB of game code`);
if (!res) {
  result.notVerified = ["network", "draws"]; result.notVerifiedWhy = NO_CHROME;
  if (!JSON_OUT) console.log(`NOT VERIFIED  network, draws: ${NO_CHROME}`);
  done(1);
}
if (process.argv.includes("--update") || !fs.existsSync(baselineFile)) {
  fs.mkdirSync(path.dirname(baselineFile), { recursive: true });
  fs.writeFileSync(baselineFile, JSON.stringify({ note: "draws per frame (main + shadow) at the budget views; budget.mjs --update", views: res.views }, null, 1) + "\n");
  result.baselineWritten = true;
  if (!JSON_OUT) console.log(`baseline written: ${path.relative(process.cwd(), baselineFile)}`);
}
const base = JSON.parse(fs.readFileSync(baselineFile, "utf8")).views;
for (const [name, v] of Object.entries(res.views)) {
  const b = base[name], total = v.main + v.shadow, bt = b ? b.main + b.shadow : total;
  const ok = total <= Math.max(bt * (1 + TOLERANCE), bt + 1);
  result.draws.push({ view: name, main: v.main, shadow: v.shadow, total, baseline: bt, ok });
  // over the baseline: said, never a failed budget (D-222); the frame rate on a phone is the bar (D-199)
  if (!JSON_OUT) console.log(`${ok ? "ok  " : "warn"}  ${`draws ${name}`.padEnd(14)} ${total} (main ${v.main} + shadow ${v.shadow}); baseline ${bt}${ok ? "" : ": heavier to draw, check it plays smoothly on a phone"}`);
}
result.ok = !fail;
done(fail ? 1 : 0);
