// ship-glb.mjs — shipping profile for a project's glbs, in place (lifted from v2's tools/ship-glb.mjs).
// D-029's release profile in glTF terms: KHR_mesh_quantization (positions 16-bit per mesh box, normals NORMAL_BITS
// bits, texcoords in [0,1] 16-bit; out-of-range UV sets stay float), redundant animation keys removed (resample,
// linear tolerance 1e-4), unused data pruned. Babylon reads the quantized attributes natively (the loader registers
// KHR_mesh_quantization). Node names and hierarchy are kept: the layout places meshes by name and
// the clips retarget by node name.
// usage: node ship-glb.mjs [--dry] [file.glb ...]   (no files: every glb under ./assets/models of the working directory)
import fs from "node:fs";
import path from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { quantize, resample, prune } from "@gltf-transform/functions";

const NORMAL_BITS = 8; // int8 normals (≤ 0.45° error); checked on vehicle, smelter and character close-ups
const root = process.cwd();
const args = process.argv.slice(2);
const dry = args.includes("--dry");
let files = args.filter((a) => a.endsWith(".glb"));
if (!files.length) files = fs.readdirSync(path.join(root, "assets/models")).filter((f) => f.endsWith(".glb")).map((f) => path.join(root, "assets/models", f));

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
let before = 0, after = 0;
for (const file of files) {
  const src = fs.readFileSync(file);
  const doc = await io.readBinary(src);
  doc.setLogger({ debug() {}, info() {}, warn() {}, error: console.error }); // "skipping TEXCOORD out of range" is expected
  await doc.transform(
    resample({ tolerance: 1e-4 }),
    prune({ keepLeaves: true, keepAttributes: true }),
    quantize({ quantizePosition: 16, quantizeNormal: NORMAL_BITS, quantizeTexcoord: 16, quantizeWeight: 8 }),
  );
  const out = Buffer.from(await io.writeBinary(doc));
  before += src.length; after += out.length;
  console.log(`${path.basename(file).padEnd(16)} ${(src.length / 1e3).toFixed(0).padStart(6)} KB → ${(out.length / 1e3).toFixed(0).padStart(6)} KB`);
  if (!dry) fs.writeFileSync(file, out);
}
console.log(`total ${(before / 1e6).toFixed(3)} MB → ${(after / 1e6).toFixed(3)} MB${dry ? " (dry run)" : ""}`);
