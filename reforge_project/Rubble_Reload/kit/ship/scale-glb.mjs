// scale-glb.mjs — a model's size baked into its own data (Tyler, 2026-11-19: "nướng vào glb"). A size kept as a scale
// in the scene hides the object's real size from everyone reading the layout, and it is how the characters drifted
// apart; check/scale.mjs finds those, and this is what fixes one.
//
// It has to change the vertex data, not the node: World.place sets a node's scaling from the layout
// (`t.scaling.set(...n.scl)`), so whatever transform the glb's own node carries is overwritten and a scale baked there
// would do nothing.
//
// The file is written back in the kit's shipping profile (ship-glb.mjs: quantized positions, normals, texcoords, keys
// resampled, unused data pruned), because the data has to be dequantized to be scaled at all. Meshes it is not told to
// scale go through that round trip too and come back within the profile's own tolerance.
// usage: node scale-glb.mjs <file.glb> <factor> <mesh name> [mesh name ...] [--dry]
import fs from "node:fs";
import path from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { quantize, resample, prune, dequantize, transformMesh } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";

const NORMAL_BITS = 8; // as ship-glb.mjs

/** the bounds of one mesh's own vertices, for the before / after report */
const boundsOf = (mesh) => {
  let min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const prim of mesh.listPrimitives()) {
    const pos = prim.getAttribute("POSITION"); if (!pos) continue;
    const el = [];
    for (let i = 0; i < pos.getCount(); i++) {
      pos.getElement(i, el);
      for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], el[k]); max[k] = Math.max(max[k], el[k]); }
    }
  }
  return min[0] === Infinity ? null : [0, 1, 2].map((k) => Math.round((max[k] - min[k]) * 1e4) / 1e4);
};

export async function scaleGlb(file, factor, names, { dry = false } = {}) {
  // a factor that is a number above 0, checked before anything is read or written (Codex's audit of SK: "two" became NaN
  // and every named mesh was written at 0 × 0 × 0)
  const s = Number(factor);
  if (String(factor).trim() === "" || !Number.isFinite(s) || s <= 0) throw new Error(`the factor must be a number above 0, not ${JSON.stringify(String(factor))}`);
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder });
  const doc = await io.read(file);
  const want = new Set(names);
  const all = doc.getRoot().listMeshes();
  const hit = all.filter((m) => want.has(m.getName()));
  const missing = [...want].filter((n) => !all.some((m) => m.getName() === n));
  if (missing.length) throw new Error(`${path.basename(file)} has no mesh called ${missing.join(", ")}`);

  // quantized vertices cannot be transformed in place: back to float, scale, then the shipping profile again
  await doc.transform(dequantize());
  const before = Object.fromEntries(hit.map((m) => [m.getName(), boundsOf(m)]));
  const M = [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, 0, 0, 0, 1];   // uniform, so normals are unchanged
  for (const m of hit) transformMesh(m, M);
  const after = Object.fromEntries(hit.map((m) => [m.getName(), boundsOf(m)]));

  await doc.transform(
    resample(),
    prune(),
    quantize({ quantizePosition: 16, quantizeNormal: NORMAL_BITS, quantizeTexcoord: 16, quantizeWeight: 8 }),
  );
  // what was made, checked before the file is replaced: each axis that had a size has a real one still (a flat mesh may stay flat)
  const bad = hit.map((m) => m.getName()).filter((n) => !after[n] || after[n].some((v, i) => !Number.isFinite(v) || ((before[n]?.[i] ?? 0) > 0 && v <= 0)));
  if (bad.length) throw new Error(`the scaled ${bad.join(", ")} came out without a size: the file was not changed`);
  // a new file beside it, then renamed over it: an interrupted write leaves the original as it was
  if (!dry) { const tmp = `${file}.${process.pid}.tmp`; try { await io.write(tmp, doc); fs.renameSync(tmp, file); } finally { fs.rmSync(tmp, { force: true }); } }
  return { scaled: hit.map((m) => m.getName()), before, after, untouched: all.length - hit.length };
}

const run = async () => {
  const args = process.argv.slice(2);
  const dry = args.includes("--dry");
  const [file, factor, ...names] = args.filter((a) => a !== "--dry");
  if (!file || !factor || !names.length) { console.error("usage: node scale-glb.mjs <file.glb> <factor> <mesh name ...> [--dry]"); process.exit(2); }
  if (!fs.existsSync(file)) { console.error(`[scale-glb] no file at ${path.resolve(file)}`); process.exit(2); }
  const was = fs.statSync(file).size;
  const r = await scaleGlb(file, factor, names, { dry });
  console.log(`[scale-glb] ${path.basename(file)}: ${r.scaled.length} mesh(es) × ${factor}, ${r.untouched} left as ${dry ? "they are" : "they were"}`);
  for (const n of r.scaled) console.log(`  ${n}: ${r.before[n]?.join(" × ")}  →  ${r.after[n]?.join(" × ")}`);
  if (!dry) console.log(`[scale-glb] ${was} → ${fs.statSync(file).size} bytes`);
};

if (process.argv[1] && import.meta.filename === fs.realpathSync(process.argv[1])) run().catch((e) => { console.error(`[scale-glb] ${e.message}`); process.exit(1); });
