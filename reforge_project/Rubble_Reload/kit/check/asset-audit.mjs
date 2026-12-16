// asset-audit.mjs — what ships that nothing uses. Static: every file under assets/ (textures, ui, audio, env, fonts)
// whose name appears in no data file (assets/*.json) and no source (src/, the generated manifest left out), and every
// glb mesh named nowhere (a layout "mesh", a quoted name or a name prefix in the source). Runtime (--url): the textures
// the scene actually created after the page ran (and, with --bot, after a bot played to its end), so a texture held only
// by an unused material shows up too. Candidates, not verdicts: check each before removing it. Lifted from 009 M7a
// (7 textures, 1 icon, 15 meshes and 14 clips nobody used: 3.139 → 2.881 MB with no visible change).
// usage (from the project): node ../../packages/playable-kit/check/asset-audit.mjs [--url http://localhost:5190/]
//                           [--bot tools/autoplay.js --bot-args '["won",300,"greedy",90]']
import fs from "node:fs";
import path from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { openPage, args } from "../capture/page.mjs";

const { opt } = args();
const root = process.cwd(), A = path.join(root, "assets");
const walk = (d) => fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]) : [];
const data = fs.readdirSync(A).filter((f) => f.endsWith(".json")).map((f) => fs.readFileSync(path.join(A, f), "utf8")).join("\n");
const src = walk(path.join(root, "src")).filter((f) => /\.(ts|js|mjs)$/.test(f) && !f.includes("manifest")).map((f) => fs.readFileSync(f, "utf8")).join("\n");
const text = data + "\n" + src;
const kb = (f) => (fs.statSync(f).size / 1024).toFixed(1).padStart(7) + " KB";
// a name built in a template: `${K}_Base` with "Twin" quoted somewhere (009's towers)
const templated = (n) => n.split("_").some((_, k, p) => k > 0 && src.includes(`"${p.slice(0, k).join("_")}"`) && src.includes(`}_${p.slice(k).join("_")}\``));
const named = (n) => new RegExp(`(^|[^A-Za-z0-9_])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^A-Za-z0-9_]|$)`).test(text);

console.log("[audit] files no data file or source names:");
const files = ["textures", "ui", "audio", "env", "fonts"].flatMap((d) => walk(path.join(A, d)));
let unused = 0;
for (const f of files) { const base = path.basename(f).replace(/\.[^.]+$/, ""); if (!named(base)) { unused += fs.statSync(f).size; console.log(`  ${kb(f)}  ${path.relative(root, f)}`); } }
console.log(`  = ${(unused / 1024).toFixed(1)} KB`);

console.log("[audit] glb meshes named nowhere (no layout \"mesh\", no quoted name, no prefix in the source):");
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
for (const f of walk(path.join(A, "models")).filter((f) => f.endsWith(".glb"))) {
  const r = (await io.read(f)).getRoot();
  for (const m of r.listMeshes()) {
    const names = [m.getName(), ...r.listNodes().filter((n) => n.getMesh() === m).map((n) => n.getName())];
    const used = names.some((n) => data.includes(`"mesh":"${n}"`) || src.includes(`"${n}"`) || src.includes(`"${n.replace(/[._]?\d+$/, "")}`) || templated(n));
    if (used) continue;
    let bytes = 0; for (const p of m.listPrimitives()) { for (const s of p.listSemantics()) bytes += p.getAttribute(s).getArray().byteLength; bytes += p.getIndices()?.getArray().byteLength ?? 0; }
    console.log(`  ${(bytes / 1024).toFixed(1).padStart(7)} KB  ${path.basename(f)}: ${m.getName()}`);
  }
  const clips = r.listAnimations().map((a) => a.getName()).filter((n) => !src.includes(`"${n}"`));
  if (clips.length) console.log(`           ${path.basename(f)} clips named nowhere in the source: ${clips.join(", ")}`);
}

if (opt.url) {
  const page = await openPage({ size: [590, 1034] });
  await page.nav(opt.url, 300);
  await page.waitFor("!!window.pk");
  if (opt.bot) {
    const bot = fs.readFileSync(opt.bot, "utf8").replace(/^\s*\/\/.*$/gm, "").trim().replace(/;$/, "");
    const botArgs = JSON.parse(opt["bot-args"] ?? "[]").map((a) => JSON.stringify(a)).join(", ");
    console.log("[audit] bot:", String(await page.eval(`(async () => { const r = await (${bot})(${botArgs}); return typeof r === "string" ? r.slice(0, 120) : "done"; })()`)).slice(0, 120));
  } else await new Promise((r) => setTimeout(r, 5000));
  const created = await page.eval(`JSON.stringify(pk.scene.textures.map((t) => (t.name || "") + "|" + String(t.url || "").split("/").pop().split("?")[0]))`);
  await page.close();
  const seen = new Set(created.flatMap((s) => s.split("|")).map((s) => s.replace(/\.[a-z0-9]+$/i, "").replace(/:.*$/, "")).filter(Boolean));
  console.log("[audit] textures the scene never created (ui images are DOM and not counted):");
  for (const f of walk(path.join(A, "textures"))) { const base = path.basename(f).replace(/\.[^.]+$/, ""); if (![...seen].some((s) => s === base || s.endsWith("/" + base) || s.startsWith(base + "-") || s.startsWith(base + "."))) console.log(`  ${kb(f)}  ${path.relative(root, f)}`); }
}
process.exit(0);
