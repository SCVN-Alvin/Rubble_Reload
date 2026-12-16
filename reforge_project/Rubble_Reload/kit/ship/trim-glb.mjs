// trim-glb.mjs — drop what a playable never uses from a shipped glb: animation clips by name and vertex attributes by
// semantic (a TANGENT on meshes whose materials have no normal map, a TEXCOORD_1 no material samples), then prune.
// Meshes, node names and hierarchy are untouched (pick-glb.mjs drops meshes). Every named clip must exist: a misspelt
// name fails instead of shipping the clip. Run after ship-glb.mjs (quantization), in place or to a new file.
// usage: node trim-glb.mjs <in.glb> <out.glb> [--anims "A,B,…"] [--attrs "TANGENT,TEXCOORD_1"]
import fs from "node:fs";
import path from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { prune } from "@gltf-transform/functions";

const args = process.argv.slice(2);
const [src, out] = args;
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1].split(",").map((s) => s.trim()).filter(Boolean) : []; };
const anims = new Set(opt("--anims")), attrs = new Set(opt("--attrs"));
if (!src || !out || (!anims.size && !attrs.size)) { console.error('usage: node trim-glb.mjs <in.glb> <out.glb> [--anims "A,B"] [--attrs "TANGENT,TEXCOORD_1"]'); process.exit(1); }

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(src);
const root = doc.getRoot();
const found = root.listAnimations().filter((a) => anims.has(a.getName()));
const missing = [...anims].filter((n) => !found.some((a) => a.getName() === n));
if (missing.length) { console.error(`${path.basename(src)}: no clip ${missing.join(", ")}`); process.exit(1); }
for (const a of found) a.dispose();
let dropped = 0;
for (const m of root.listMeshes()) for (const p of m.listPrimitives()) for (const s of attrs) if (p.getAttribute(s)) { p.setAttribute(s, null); dropped++; }
await doc.transform(prune({ keepLeaves: true, keepAttributes: true }));
fs.mkdirSync(path.dirname(out), { recursive: true });
const before = fs.statSync(src).size;
await io.write(out, doc);
console.log(`${path.basename(src)} ${(before / 1e3).toFixed(0)} KB → ${path.basename(out)} ${(fs.statSync(out).size / 1e3).toFixed(0)} KB (${found.length} clips, ${dropped} attributes dropped)`);
