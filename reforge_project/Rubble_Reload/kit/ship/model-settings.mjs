// model-settings.mjs — Unity's Model Import Settings for a project's glb, done on the glb itself (there is no source
// file kept to import again from: an FBX was converted on import). Read by the edit mode's Import Settings window
// (src/editor/importsettings.ts) through the asset server (build/assets-edit.mjs: GET /__assets/model/info, POST
// /__assets/model/apply, which keeps the version before in the dev server's trash).
//   modelInfo(file)            what the model is: its size on disk, meshes, triangles, textures and their sizes, clips and
//                              their lengths, skins, and its bounds in metres
//   applySettings(file, s)     the settings applied in place, in this order:
//     s.scale        Scale Factor: the geometry, the nodes' places and the animated places × s (refused on a skinned model,
//                    whose bind poses would need it too: scale its object in the scene)
//     s.simplify     a share of the triangles to keep (0 … 1; meshoptimizer, as simplify-glb.mjs: seams and borders kept)
//     s.maxTexture   the textures' largest side (sharp, the image kept in its format)
//     s.clips        { name: newName | null }: a clip renamed, or (null) taken out
// usage (a check by hand): node model-settings.mjs info <file.glb>
import fs from "node:fs";
import { NodeIO, PropertyType, getBounds } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { weld, simplify, prune, dedup, textureCompress, transformMesh } from "@gltf-transform/functions";
import { MeshoptSimplifier } from "meshoptimizer";

const io = () => new NodeIO().registerExtensions(ALL_EXTENSIONS);
const quiet = (doc) => doc.setLogger({ debug() {}, info() {}, warn() {}, error: console.error });
const trisOf = (mesh) => mesh.listPrimitives().reduce((n, p) => n + Math.floor((p.getIndices()?.getCount() ?? p.getAttribute("POSITION")?.getCount() ?? 0) / 3), 0);
const r3 = (x) => Math.round(x * 1000) / 1000;

export async function modelInfo(file) {
  const doc = await io().read(file); quiet(doc);
  const root = doc.getRoot(), scene = root.getDefaultScene() ?? root.listScenes()[0];
  const b = scene ? getBounds(scene) : null;
  const size = b && Number.isFinite(b.min[0]) ? b.max.map((v, i) => r3(v - b.min[i])) : null;
  return {
    bytes: fs.statSync(file).size,
    // each mesh's own size (a family glb holds many, each in its own space at the origin), by a node that draws it
    meshes: root.listMeshes().map((m) => { const n = root.listNodes().find((x) => x.getMesh() === m), mb = n ? getBounds(n) : null; return { name: m.getName(), tris: trisOf(m), size: mb && Number.isFinite(mb.min[0]) ? mb.max.map((v, i) => r3(v - mb.min[i])) : null }; }),
    tris: root.listMeshes().reduce((n, m) => n + trisOf(m), 0),
    // `used`: a material holds it
    textures: root.listTextures().map((t) => ({ name: t.getName() || t.getURI() || "(unnamed)", mime: t.getMimeType(), size: t.getSize(), bytes: t.getImage()?.byteLength ?? 0, used: t.listParents().some((x) => x.propertyType === "Material") })),
    clips: root.listAnimations().map((a) => ({ name: a.getName(), seconds: r3(Math.max(0, ...a.listSamplers().map((s) => { const i = s.getInput(); return i ? i.getMax([])[0] ?? 0 : 0; }))) })),
    skins: root.listSkins().length,
    size, min: b ? b.min.map(r3) : null,
  };
}

export async function applySettings(file, s) {
  const doc = await io().read(file); quiet(doc);
  const root = doc.getRoot(), done = [];
  // Scale Factor: what is drawn and where its parts sit, not the nodes' own scale (World takes each mesh in its own space)
  if (s.scale && s.scale !== 1) {
    const k = +s.scale;
    if (!(k > 0) || k > 1000) throw new Error(`a scale of ${s.scale}: between 0 and 1000`);
    if (root.listSkins().length) throw new Error("a skinned model (a character): its bind poses would need the scale too; scale its object in the scene instead");
    // each position accessor once (meshes that share one, a model's repeated parts, keep sharing it: transformMesh would
    // copy it for each); a quantized one (integers) through transformMesh, which turns it back to floats
    const m = [k, 0, 0, 0, 0, k, 0, 0, 0, 0, k, 0, 0, 0, 0, 1], seen = new Set();
    for (const mesh of root.listMeshes()) {
      const prims = mesh.listPrimitives(), accs = prims.flatMap((p) => [p.getAttribute("POSITION"), ...p.listTargets().map((t) => t.getAttribute("POSITION"))]).filter(Boolean);
      if (accs.some((a) => a.getNormalized() || !(a.getArray() instanceof Float32Array))) { transformMesh(mesh, m); continue; }
      for (const a of accs) { if (seen.has(a)) continue; seen.add(a); const arr = a.getArray().slice(); for (let i = 0; i < arr.length; i++) arr[i] *= k; a.setArray(arr); }
    }
    for (const node of root.listNodes()) { const t = node.getTranslation(); node.setTranslation([t[0] * k, t[1] * k, t[2] * k]); }
    // each translation output once: two channels may share a sampler, and two samplers an output (Codex's audit of SK:
    // a shared one was scaled per channel, ×4 for ×2)
    const outs = new Set();
    for (const a of root.listAnimations()) for (const c of a.listChannels()) {
      if (c.getTargetPath() !== "translation") continue;
      const out = c.getSampler()?.getOutput(); if (!out || outs.has(out)) continue;
      outs.add(out);
      const arr = out.getArray().slice(); for (let i = 0; i < arr.length; i++) arr[i] *= k; out.setArray(arr);
    }
    done.push(`scale ×${k}`);
  }
  // clips renamed or taken out (Unity's clip list)
  for (const [name, to] of Object.entries(s.clips ?? {})) {
    const a = root.listAnimations().find((x) => x.getName() === name); if (!a) continue;
    if (to === null) { a.dispose(); done.push(`clip ${name} taken out`); }
    else if (typeof to === "string" && to.trim() && to !== name) { a.setName(to.trim()); done.push(`clip ${name} → ${to.trim()}`); }
  }
  if (s.simplify && s.simplify < 1) {
    const ratio = Math.max(0.02, Math.min(1, +s.simplify)), before = root.listMeshes().reduce((n, m) => n + trisOf(m), 0);
    await MeshoptSimplifier.ready;
    await doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.002 }));
    const after = root.listMeshes().reduce((n, m) => n + trisOf(m), 0);
    done.push(`triangles ${before} → ${after}`);
  }
  if (s.maxTexture) {
    const n = Math.round(+s.maxTexture), big = root.listTextures().filter((t) => { const z = t.getSize(); return z && Math.max(z[0], z[1]) > n; });
    if (big.length) {
      const sharp = (await import("sharp")).default;
      await doc.transform(textureCompress({ encoder: sharp, resize: [n, n], pattern: null }));
      done.push(`${big.length} texture(s) to ${n} px at most`);
    }
  }
  // shared data merged back (a simplified mesh's twins), then what nothing uses taken out
  // (accessors only: the meshes keep their own names, the materials theirs: the kit loads both by name; and no material
  // or texture is taken out, used or not: Apply changes what was asked, nothing else)
  await doc.transform(dedup({ propertyTypes: [PropertyType.ACCESSOR] }), prune({ propertyTypes: [PropertyType.ACCESSOR], keepLeaves: true, keepAttributes: true }));
  await io().write(file, doc);
  return done;
}

if (process.argv[1] && import.meta.filename === fs.realpathSync(process.argv[1]) && process.argv[2] === "info") console.log(JSON.stringify(await modelInfo(process.argv[3]), null, 1));
