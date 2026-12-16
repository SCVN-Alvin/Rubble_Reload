// simplify-glb.mjs — cuts a glb's triangles with meshoptimizer, which keeps the mesh closed and its texture seams intact
// (new in 003, after M6: Blender's collapse decimation, run on a mesh split at its UV seams, tore every UV island off its
// neighbour and opened see-through cracks; welded first, it collapsed across the seams and smeared the texture).
// meshoptimizer collapses an edge only where the result keeps every attribute continuous: seam vertices move only along
// the seam, mesh borders stay locked (--lock-border), so the shell stays shut and the atlas lines up.
// Measured on 009's Tripo towers (A-70): at 1 % error it still broke a thin tab and squared bolts at the game camera,
// so the towers ship unsimplified; use it only with a close-up check at the game camera against the source.
// Per mesh: weld identical vertices, simplify to `ratio` of the triangles unless that exceeds `error` (relative to the
// mesh's extent; the error wins), prune. Run before ship-glb.mjs (quantization).
// usage: node simplify-glb.mjs <in.glb> <out.glb> [--ratio 0.5] [--error 0.002] [--lock-border]
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { weld, simplify, prune } from "@gltf-transform/functions";
import { MeshoptSimplifier } from "meshoptimizer";

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i < 0 ? d : args[i + 1]; };
const valued = ["--ratio", "--error"];
const [src, dst] = args.filter((a, i) => !a.startsWith("--") && !valued.includes(args[i - 1]));
const ratio = +opt("--ratio", 0.5), error = +opt("--error", 0.002), lockBorder = args.includes("--lock-border");

await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(src);
const tris = () => doc.getRoot().listMeshes().map((m) => [m.getName(), m.listPrimitives().reduce((n, p) => n + (p.getIndices()?.getCount() ?? 0) / 3, 0)]);
const before = Object.fromEntries(tris());
await doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio, error, lockBorder }), prune());
for (const [name, n] of tris()) console.log(`[simplify] ${name}: ${before[name]} → ${n} tris`);
await io.write(dst, doc);
