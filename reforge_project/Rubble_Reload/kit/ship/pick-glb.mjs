// pick-glb.mjs — copy a glb keeping only the named meshes (and the nodes above them), then prune what nothing uses.
// For taking a few resources out of another project's converted family glb (003 takes v2's) without its whole family.
// Animations and skins are kept when their nodes survive; node names and hierarchy stay (layouts place meshes by name).
// usage: node pick-glb.mjs <in.glb> <out.glb> <mesh name> [<mesh name> ...]
import fs from "node:fs";
import path from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { prune } from "@gltf-transform/functions";

const [src, out, ...names] = process.argv.slice(2);
if (!src || !out || !names.length) { console.error("usage: node pick-glb.mjs <in.glb> <out.glb> <mesh> [...]"); process.exit(1); }
const want = new Set(names);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(src);
const root = doc.getRoot();
const found = new Set(root.listMeshes().map((m) => m.getName()).filter((n) => want.has(n)));
const missing = names.filter((n) => !found.has(n));
if (missing.length) { console.error(`${path.basename(src)}: no mesh ${missing.join(", ")}`); process.exit(1); }

// a node stays when it or something below it carries a wanted mesh
const keeps = (node) => (node.getMesh() && want.has(node.getMesh().getName())) || node.listChildren().some(keeps);
for (const node of root.listNodes()) {
  if (keeps(node)) { if (node.getMesh() && !want.has(node.getMesh().getName())) node.setMesh(null); continue; }
  node.dispose();
}
await doc.transform(prune({ keepLeaves: false, keepAttributes: true }));
fs.mkdirSync(path.dirname(out), { recursive: true });
await io.write(out, doc);
const kb = (f) => (fs.statSync(f).size / 1e3).toFixed(0);
console.log(`${path.basename(src)} ${kb(src)} KB → ${path.basename(out)} ${kb(out)} KB (${found.size} meshes)`);
