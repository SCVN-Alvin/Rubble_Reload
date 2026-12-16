// validate-glb.mjs — a glb checked before it ships (D-088, from pascalorg/skills' glb-web-export): the Khronos glTF
// validator's report (errors fail; warnings, infos and hints listed), then what the file holds (node names, meshes,
// triangles, skins, animation clips with their lengths, the scene's bounds and each mesh node's) and, with --before, what
// must not break between two versions of the same asset (a conversion, ship-glb, trim-glb, pick-glb, simplify-glb):
// every node name and clip still there, bounds within --tolerance, clip lengths unchanged. Names or clips removed on
// purpose are listed with --dropped. Exit 0 when valid and nothing broke, 1 otherwise. Reads only; --json writes the
// report inside the working directory (the project), e.g. into evidence/<milestone>/.
// usage: node kit/ship/validate-glb.mjs <file.glb> [--before <old.glb>] [--dropped "Name,Clip"] [--tolerance 0.01]
//                                       [--json <out.json>]
//   --tolerance: the share of the larger extent a bound may move (0.01 = 1 %; quantization moves them a little)
import fs from "node:fs";
import path from "node:path";
import { inspectGlb as inspect, validateGlb as validate } from "./glb-check.mjs";

const fail = (msg, code = 1) => { console.error(`validate-glb: ${msg}`); process.exit(code); };
const argv = process.argv.slice(2);
const USAGE = 'usage: node kit/ship/validate-glb.mjs <file.glb> [--before <old.glb>] [--dropped "Name,Clip"] [--tolerance 0.01] [--json <out.json>]';
if (!argv.length || argv.includes("--help") || argv.includes("-h")) { console.log(USAGE); process.exit(argv.length ? 0 : 2); }
const valued = new Set(["--before", "--dropped", "--tolerance", "--json"]);
for (const a of argv) if (a.startsWith("--") && !valued.has(a)) fail(`unknown option ${a}`, 2);
const flag = (n) => { const i = argv.indexOf(n); if (i < 0) return undefined; const v = argv[i + 1]; if (v === undefined || v.startsWith("--")) fail(`${n} needs a value`, 2); return v; };
const positional = argv.filter((a, i) => !a.startsWith("--") && !valued.has(argv[i - 1]));
const file = positional[0], beforeFile = flag("--before"), jsonOut = flag("--json"), tol = Number(flag("--tolerance") ?? "0.01");
const dropped = new Set((flag("--dropped") ?? "").split(",").map((s) => s.trim()).filter(Boolean));
if (!file) fail("no glb given", 2);
for (const f of [file, beforeFile].filter(Boolean)) if (!fs.existsSync(f) || !fs.statSync(f).isFile()) fail(`${f} is not a file`, 2);
if (!(tol >= 0)) fail("--tolerance must be 0 or more", 2);
const root = fs.realpathSync(process.cwd());
let jsonPath = null;
if (jsonOut) {
  let a = path.resolve(jsonOut), rest = [];
  while (!fs.existsSync(a)) { rest.unshift(path.basename(a)); a = path.dirname(a); }
  jsonPath = path.join(fs.realpathSync(a), ...rest);
  if (!jsonPath.startsWith(root + path.sep)) fail(`refused: ${jsonOut} is outside the project (${root})`, 3);
}

// 1. the Khronos validator and 2. what the file holds: ship/glb-check.mjs (shared with the edit mode's import)
const r4 = (v) => Math.round(v * 1e4) / 1e4;

// 3. before → after
function compare(b, a) {
  const broke = [], changed = [];
  for (const [n, c] of Object.entries(b.names)) {
    const now = a.names[n] ?? 0;
    if (now < c && !dropped.has(n)) broke.push(`node "${n}" ${now ? `${c} → ${now}` : "missing"}`);
    else if (now !== c) changed.push(`node "${n}" ${c} → ${now}${dropped.has(n) ? " (dropped on purpose)" : ""}`);
  }
  for (const n of Object.keys(a.names)) if (!(n in b.names)) changed.push(`node "${n}" added`);
  for (const [n, c] of Object.entries(b.clips)) {
    const now = a.clips[n];
    if (!now) { (dropped.has(n) ? changed : broke).push(`clip "${n}" missing${dropped.has(n) ? " (dropped on purpose)" : ""}`); continue; }
    if (Math.abs(now.seconds - c.seconds) > 1e-3) broke.push(`clip "${n}" ${c.seconds} s → ${now.seconds} s`);
    if (now.channels !== c.channels) changed.push(`clip "${n}" channels ${c.channels} → ${now.channels}`);
  }
  for (const n of Object.keys(a.clips)) if (!(n in b.clips)) changed.push(`clip "${n}" added`);
  const moved = (x, y) => { const ext = Math.max(1e-6, ...x.size, ...y.size); const d = Math.max(...x.min.map((v, i) => Math.abs(v - y.min[i])), ...x.max.map((v, i) => Math.abs(v - y.max[i]))); return { d: r4(d), share: d / ext }; };
  if (b.sceneBounds && a.sceneBounds) { const m = moved(b.sceneBounds, a.sceneBounds); if (m.share > tol) broke.push(`scene bounds moved ${m.d} (${(m.share * 100).toFixed(2)} % of its size): ${JSON.stringify(b.sceneBounds.size)} → ${JSON.stringify(a.sceneBounds.size)}`); }
  for (const [n, x] of Object.entries(b.meshBounds)) {
    const y = a.meshBounds[n]; if (!y) continue;
    const m = moved(x, y);
    if (m.share > tol) broke.push(`mesh "${n}" bounds moved ${m.d} (${(m.share * 100).toFixed(2)} %): size ${JSON.stringify(x.size)} → ${JSON.stringify(y.size)}`);
  }
  const delta = { bytes: `${b.bytes} → ${a.bytes}`, triangles: `${b.triangles} → ${a.triangles}`, nodes: `${b.nodes} → ${a.nodes}`, clips: `${Object.keys(b.clips).length} → ${Object.keys(a.clips).length}` };
  return { broke, changed, delta };
}

const rel = (f) => path.relative(root, path.resolve(f)) || f;
const report = { file: rel(file), validation: await validate(file), contents: await inspect(file) };
if (beforeFile) report.before = { file: rel(beforeFile), validation: await validate(beforeFile), contents: await inspect(beforeFile) };
let ok = true;
const v = report.validation, c = report.contents;
console.log(`[validate-glb] ${report.file}: ${v.validator === "none" ? v.note : `${v.validator}: ${v.errors} errors, ${v.warnings} warnings, ${v.infos} infos, ${v.hints} hints`}`);
if (v.validator !== "none") { if (v.errors) ok = false; for (const m of v.messages.filter((m) => m.severity === "error" || m.severity === "warning").slice(0, 20)) console.log(`  ${m.severity} ${m.code}: ${m.message}${m.pointer ? ` (${m.pointer})` : ""}`); }
if (c.readError) { ok = false; console.log(`  could not read: ${c.readError}`); }
else {
  console.log(`  ${c.bytes} bytes; ${c.nodes} nodes, ${c.meshes} meshes, ${c.triangles} triangles, ${c.skins} skins, ${Object.keys(c.clips).length} clips; extensions: ${c.extensions.join(", ") || "none"}`);
  if (c.sceneBounds) console.log(`  scene bounds min ${JSON.stringify(c.sceneBounds.min)} max ${JSON.stringify(c.sceneBounds.max)} size ${JSON.stringify(c.sceneBounds.size)}`);
  console.log(`  nodes: ${Object.entries(c.names).map(([n, k]) => (k > 1 ? `${n} ×${k}` : n)).join(", ")}`);
  if (Object.keys(c.clips).length) console.log(`  clips: ${Object.entries(c.clips).map(([n, x]) => `${n} ${x.seconds} s`).join(", ")}`);
}
if (report.before) {
  const b = report.before;
  if (b.contents.readError) { ok = false; console.log(`  before: could not read ${b.file}: ${b.contents.readError}`); }
  else if (!c.readError) {
    report.compare = compare(b.contents, c);
    const { broke, changed, delta } = report.compare;
    console.log(`[validate-glb] before ${b.file} → after ${report.file}: ${Object.entries(delta).map(([k, x]) => `${k} ${x}`).join(", ")}`);
    for (const x of broke) console.log(`  BROKE   ${x}`);
    for (const x of changed) console.log(`  changed ${x}`);
    if (!broke.length) console.log(`  nothing broke (node names, clips and their lengths kept; bounds within ${(tol * 100).toFixed(1)} %)`);
    if (broke.length) ok = false;
  }
}
report.ok = ok;
if (jsonPath) { fs.mkdirSync(path.dirname(jsonPath), { recursive: true }); fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2) + "\n"); console.log(`[validate-glb] wrote ${path.relative(root, jsonPath)}`); }
console.log(`[validate-glb] ${ok ? "ok" : "FAILED"}`);
process.exit(ok ? 0 : 1);
