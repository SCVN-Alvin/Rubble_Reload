// copy-clips.mjs — copy clips from one rig glb to another whose bones have the same names (two Mixamo-style humanoids
// exported from the same family, e.g. Bulldozer Master's Player and Customer), keys only, no retargeting of proportions.
// A bone's local rotation key is copied as it is, except the root bone's (Hips): the two files may carry the armature's
// axis conversion on different nodes (one file's Hips rests turned −90° about x, the other's upright), so its keys are
// put in the target's frame: key' = C · key with C = targetRest · sourceRest⁻¹, and its position keys likewise, scaled by
// the ratio of the two rests' heights. Other bones' position and scale keys are left out (the target keeps its own
// proportions). Channels on nodes the target lacks (fingers it has none of, the armature) are skipped and counted.
// usage: node copy-clips.mjs <target.glb> <source.glb> --clips Run[=NewName],... [--root Hips] [--drop Clip,...] [--prefix p]
//        [--out file.glb]
//   (no --out: the target is written in place; --drop removes the target's own clips by name; --prefix: the source's bone
//   names carry it ("mixamorig:Hips", a Mixamo FBX through Blender) and are matched without it. A source with no skin, an
//   armature and its clip alone, has its bones read as every node the clips move)
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { prune } from "@gltf-transform/functions";

const [dstPath, srcPath, ...rest] = process.argv.slice(2);
const arg = (k) => (rest.includes(k) ? rest[rest.indexOf(k) + 1] : null);
if (!dstPath || !srcPath || !arg("--clips")) { console.error("usage: node copy-clips.mjs <target.glb> <source.glb> --clips Run[=NewName],... [--root Hips] [--drop Clip,...] [--out file.glb]"); process.exit(2); }
const clips = arg("--clips").split(",").map((c) => c.split("="));
const rootName = arg("--root") ?? "Hips", prefix = arg("--prefix") ?? "";
const bare = (n) => (prefix && n?.startsWith(prefix) ? n.slice(prefix.length) : n ?? "");
const drop = new Set((arg("--drop") ?? "").split(",").filter(Boolean));
const out = arg("--out") ?? dstPath;

// quaternions [x, y, z, w]
const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qinv = (q) => [-q[0], -q[1], -q[2], q[3]];
const qrot = (q, v) => { const r = qmul(qmul(q, [v[0], v[1], v[2], 0]), qinv(q)); return [r[0], r[1], r[2]]; };

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const dst = await io.read(dstPath), src = await io.read(srcPath);
const joints = (doc) => {
  const m = new Map(), skins = doc.getRoot().listSkins();
  const nodes = skins.length ? skins.flatMap((s) => s.listJoints()) : doc.getRoot().listAnimations().flatMap((a) => a.listChannels().map((c) => c.getTargetNode()).filter(Boolean));
  for (const j of nodes) { const k = bare(j.getName()); if (!m.has(k)) m.set(k, j); }
  return m;
};
const dj = joints(dst), sj = joints(src);
const dRoot = dj.get(rootName), sRoot = sj.get(rootName);
if (!dRoot || !sRoot) { console.error(`[copy-clips] no bone "${rootName}" in both files`); process.exit(1); }
const C = qmul(dRoot.getRotation(), qinv(sRoot.getRotation()));
const hs = Math.hypot(...sRoot.getTranslation()), hd = Math.hypot(...dRoot.getTranslation());
const scale = hs > 1e-6 ? hd / hs : 1;
const buffer = dst.getRoot().listBuffers()[0];

// a dropped clip's key accessors may be shared with a kept clip (an exporter dedupes them): only the clip goes here, and
// prune() below removes what nothing uses any more
for (const a of dst.getRoot().listAnimations()) if (drop.has(a.getName())) { for (const c of a.listChannels()) c.dispose(); for (const s of a.listSamplers()) s.dispose(); a.dispose(); }
for (const [from, to = from] of clips) {
  const clip = src.getRoot().listAnimations().find((x) => x.getName() === from);
  if (!clip) { console.error(`[copy-clips] no clip "${from}" in ${srcPath}`); process.exit(1); }
  if (dst.getRoot().listAnimations().some((x) => x.getName() === to)) { console.error(`[copy-clips] the target has a clip "${to}" already (--drop it first)`); process.exit(1); }
  const anim = dst.createAnimation(to);
  let copied = 0, skipped = 0;
  for (const ch of clip.listChannels()) {
    const node = dj.get(bare(ch.getTargetNode()?.getName())), path = ch.getTargetPath(), isRoot = node === dRoot;
    if (!node || path === "scale" || path === "weights" || (path === "translation" && !isRoot)) { skipped++; continue; }
    const s = ch.getSampler(), inp = s.getInput(), outp = s.getOutput();
    const times = Array.from(inp.getArray()), size = path === "rotation" ? 4 : 3;
    // the source's values unpacked (a normalized integer accessor read as floats)
    const vals = new Float32Array(outp.getCount() * size), el = [];
    for (let i = 0; i < outp.getCount(); i++) { outp.getElement(i, el); vals.set(el.slice(0, size), i * size); }
    if (isRoot) for (let i = 0; i < vals.length / size; i++) {
      const v = Array.from(vals.subarray(i * size, i * size + size));
      vals.set(path === "rotation" ? qmul(C, v) : qrot(C, v).map((x) => x * scale), i * size);
    }
    const input = dst.createAccessor().setType("SCALAR").setArray(new Float32Array(times)).setBuffer(buffer);
    const output = dst.createAccessor().setType(size === 4 ? "VEC4" : "VEC3").setArray(vals).setBuffer(buffer);
    const sampler = dst.createAnimationSampler().setInput(input).setOutput(output).setInterpolation(s.getInterpolation());
    anim.addSampler(sampler).addChannel(dst.createAnimationChannel().setTargetNode(node).setTargetPath(path).setSampler(sampler));
    copied++;
  }
  console.log(`[copy-clips] ${from} → ${to}: ${copied} channels copied, ${skipped} skipped (no such bone, or a non-root position/scale)`);
}
if (drop.size) await dst.transform(prune());
await io.write(out, dst);
console.log(`[copy-clips] wrote ${out} (root ${rootName}: frame ${C.map((v) => +v.toFixed(3))}, height ×${scale.toFixed(3)})`);
