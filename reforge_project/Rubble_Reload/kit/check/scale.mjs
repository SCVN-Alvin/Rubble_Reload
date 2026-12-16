// scale.mjs — sizes that live in the scene instead of in the model (Tyler, 2026-11-19). A model's size belongs in its
// glb: with it there, `scl` in the layout is [1, 1, 1] and the numbers an artist reads in the editor are the object's
// real size. A size set by scaling the whole object in the scene hides that, and it is how the characters drifted apart
// — 003 draws the same human at 1.00, 1.20 and 1.48, three heights of one model.
//
// What this reports, and why only this: a scale that is the SAME on all three axes is a size, and it should have been
// baked into the glb. A scale that differs by axis is a stretch — a wall or a floor piece pulled to fit a gap — which
// is ordinary level work and cannot be baked without a new mesh for every stretch. 003 has 131 scaled objects of which
// only 11 are uniform: a rule that asked for [1, 1, 1] everywhere would refuse 120 pieces of honest level-building.
//
// Exits 1 when a uniform scale is found, so it can gate a build; 0 when the layout is clean (stretches do not fail it).
// `--warn` says it and exits 0 anyway: that is how the starter's build runs it, because the starter's own crates are
// two prefabs of six panels each and their size lives in how the panels are arranged, not in one mesh — baking that is
// rebuilding the prefab, not multiplying a number, so the build says so rather than refusing to run (Tyler, 2026-11-19).
// usage (from the project): node ../../packages/playable-kit/check/scale.mjs [assets/layout.json] [--quiet] [--warn]
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const TOL = 1e-3;
/** the three numbers of a scale, or [1,1,1] when a node has none */
const sclOf = (n) => { const s = Array.isArray(n.scl) ? n.scl : [1, 1, 1]; return [0, 1, 2].map((i) => Number(s[i] ?? 1)); };
const near = (a, b) => Math.abs(a - b) <= TOL;
export const isUniform = (s) => near(s[0], s[1]) && near(s[1], s[2]);
export const isOne = (s) => s.every((v) => near(v, 1));
const fmt = (s) => s.map((v) => Math.round(v * 1e3) / 1e3).join(", ");

/** a layout's drawn objects sorted into the two kinds of scale, plus the ones already at [1,1,1].
 * The scale that reaches an object is the one on it times the ones on every group above it, because a group that draws
 * nothing still resizes what hangs under it — 003's driver is a 1.2 group over a character whose own scl reads 1, 1, 1,
 * so an object-by-object reading finds nothing wrong and the character is still 1.2 of its model. */
export function readScales(layout) {
  const nodes = Array.isArray(layout?.nodes) ? layout.nodes : [];
  const by = new Map(nodes.filter((n) => n.path).map((n) => [n.path, n]));
  /** the scale an object is drawn at, and the nodes that put it there (the object's own first) */
  const reaching = (n) => {
    const from = [], total = [1, 1, 1];
    for (let x = n, guard = 0; x && guard < 64; x = x.parent ? by.get(x.parent) : null, guard++) {
      const s = sclOf(x);
      if (!isOne(s)) from.push({ name: String(x.path ?? "").split("/").pop(), scl: s, own: x === n });
      for (let i = 0; i < 3; i++) total[i] *= s[i];
    }
    return { total, from };
  };
  const drawn = nodes.filter((n) => n.mesh || n.rig);
  const sized = [], stretched = [];
  for (const n of drawn) {
    const { total, from } = reaching(n);
    if (isOne(total)) continue;
    const row = { path: n.path, name: String(n.path ?? "").split("/").pop(), scl: total, mesh: n.mesh ?? null,
      rig: !!(n.rig || n.skinned), factor: Math.round((1 / total[0]) * 1e4) / 1e4,
      // where it comes from: the object itself, or a group above it
      from: from.map((f) => `${f.name}${f.own ? "" : " (a group above it)"} ${fmt(f.scl)}`) };
    (isUniform(total) ? sized : stretched).push(row);
  }
  return { drawn: drawn.length, sized, stretched };
}

/** the rows grouped by what sets the size: one group that resizes six boxes is one thing to fix, not six */
export function causes(sized) {
  const by = new Map();
  for (const x of sized) {
    const key = x.from.join(" · ") || x.name;
    const g = by.get(key) ?? { key, scl: x.scl, objects: [], rig: false };
    g.objects.push(x.name); g.rig = g.rig || x.rig;
    by.set(key, g);
  }
  return [...by.values()].sort((a, b) => b.objects.length - a.objects.length);
}

export function report(r, file) {
  const out = [];
  out.push(`[scale] ${file}: ${r.drawn} drawn object(s)`);
  if (!r.sized.length) out.push(`[scale] no size set in the scene: every model carries its own size`);
  else {
    const cs = causes(r.sized);
    out.push(`[scale] ${r.sized.length} object(s) drawn at a size set in the scene, from ${cs.length} place(s):`);
    for (const c of cs.slice(0, 25)) {
      const some = c.objects.slice(0, 4).join(", ") + (c.objects.length > 4 ? `, …` : "");
      out.push(`  ${c.key}${c.rig ? " · a character" : ""}`);
      out.push(`      ${c.objects.length} object(s): ${some}`);
      out.push(`      bake it: scale the model by ${fmt([c.scl[0]])} in Blender, then set that scl to 1, 1, 1`);
    }
    if (cs.length > 25) out.push(`  …and ${cs.length - 25} more place(s)`);
  }
  if (r.stretched.length) {
    out.push(`[scale] ${r.stretched.length} object(s) stretched by axis (allowed: a piece pulled to fit, not a size)`);
    const names = r.stretched.slice(0, 6).map((x) => `${x.name} (${fmt(x.scl)})`);
    out.push(`  ${names.join(", ")}${r.stretched.length > 6 ? ", …" : ""}`);
  }
  return out;
}

const run = () => {
  const args = process.argv.slice(2).filter((a) => a !== "--quiet" && a !== "--warn");
  const quiet = process.argv.includes("--quiet"), warn = process.argv.includes("--warn");
  const file = args[0] ?? "assets/layout.json";
  if (!fs.existsSync(file)) { console.error(`[scale] no layout at ${path.resolve(file)}`); process.exit(2); }
  let layout;
  try { layout = JSON.parse(fs.readFileSync(file, "utf8")); }
  catch (e) { console.error(`[scale] ${file} is not readable JSON: ${e.message}`); process.exit(2); }
  const r = readScales(layout);
  const lines = report(r, file);
  if (r.sized.length && warn) lines.push(`[scale] a warning, not a stop: run \`yarn scale-check\` to see it on its own`);
  if (!quiet || r.sized.length) console.log(lines.join("\n"));
  process.exit(r.sized.length && !warn ? 1 : 0);
};

// run directly (not imported by its test); compared as URLs, so a project folder with a space in its name still runs it
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) run();
