// inject-clips.mjs — add clips baked by Unity (a disposable copy's Assets/Editor/BakeClips.cs: every transform's local
// pose per frame, the rig's rest pose) to a rig glb as glTF animations. Unity's local transforms map to glTF's by the
// handedness flip (position (−x, y, z), rotation (x, −y, −z, w)) and the import's unit scale (measured from the rest
// poses); the FBX → Blender → glTF path may turn a node's frame (the armature carries the FBX axis conversion: 90°), so
// each node's frame offset F (world_glb = world_unity · F, from the rest poses) is carried down the hierarchy:
// rotation key = F_parent⁻¹ · flip(unity key) · F, position key = glb rest + F_parent⁻¹ (flip(unity key − unity rest)).
// The rig's root object (the Unity GameObject the mesh is named after) is left out.
// F from each bone's rest holds only when Unity's rest and the glb's are one pose. A prefab's default can be another
// (Playable 010: 001's miner prefab rests in a T-pose, the glb arms down): each arm's F then holds the T-pose → arms-down
// turn (58–93°) and every clip carried it (hands crossed behind the back). There, one frame change for the whole body is
// right: the scale bone's F for it and every bone under it (Tyler, 2026-11-05). Which one the rig needs is measured, not
// guessed: a bone's rest offset from its parent is the same in both files when the frames match, so each way's error is
// the rest offsets' mismatch; the per-bone F is kept unless the one frame is clearly better (`--frame bone|one` forces).
// usage: node inject-clips.mjs <rig.glb> <baked.json> [--check] [--only Clip,Clip] [--rename Old=New,...] [--scale-bone Name] [--frame auto|bone|one]
//   --scale-bone: the bone whose rest offset measures the unit scale (default Hips; a quadruped's root bone, e.g. body)
//   --node Unity=glb,...: baked transforms whose names differ in the glb (a prefab that renames the FBX's nodes, e.g. rig=rig.001)
import fs from "node:fs";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";

const [glbPath, bakedPath, ...rest] = process.argv.slice(2);
const check = rest.includes("--check");
const only = rest.includes("--only") ? rest[rest.indexOf("--only") + 1].split(",") : null;
const scaleBone = rest.includes("--scale-bone") ? rest[rest.indexOf("--scale-bone") + 1] : "Hips";
const frameMode = rest.includes("--frame") ? rest[rest.indexOf("--frame") + 1] : "auto";
if (!["auto", "bone", "one"].includes(frameMode)) { console.error(`[inject-clips] --frame is auto, bone or one, not ${frameMode}`); process.exit(1); }
const rename = Object.fromEntries(rest.includes("--rename") ? rest[rest.indexOf("--rename") + 1].split(",").map((p) => p.split("=")) : []);
const baked = JSON.parse(fs.readFileSync(bakedPath, "utf8"));
const nodeMap = Object.fromEntries(rest.includes("--node") ? rest[rest.indexOf("--node") + 1].split(",").map((p) => p.split("=")) : []);
baked.nodes = baked.nodes.map((n) => nodeMap[n] ?? n);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(glbPath);
const root = doc.getRoot();

// quaternion helpers [x, y, z, w]
const mul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const inv = (q) => [-q[0], -q[1], -q[2], q[3]];
const rot = (q, v) => { const p = mul(mul(q, [v[0], v[1], v[2], 0]), inv(q)); return [p[0], p[1], p[2]]; };
const flipQ = (q) => [q[0], -q[1], -q[2], q[3]];
const flipP = (p) => [-p[0], p[1], p[2]];
const angle = (a, b) => { const d = Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]); return (2 * Math.acos(Math.min(1, d)) * 180) / Math.PI; };

const nodes = new Map(root.listNodes().map((n) => [n.getName(), n]));
const idx = new Map(baked.nodes.map((n, i) => [n, i]));
const pairs = [...idx].filter(([name, i]) => nodes.has(name) && i > 0 && !nodes.get(name).getMesh()).map(([name, i]) => ({ name, i, node: nodes.get(name) }));
const byNode = new Map(pairs.map((p) => [p.node, p]));
const parentPair = (p) => { for (let n = p.node.getParentNode(); n; n = n.getParentNode()) if (byNode.has(n)) return byNode.get(n); return null; };
// parents before children
const depth = (p) => { let d = 0; for (let q = parentPair(p); q; q = parentPair(q)) d++; return d; };
pairs.sort((a, b) => depth(a) - depth(b));
// unit scale: the scale bone's (the hips') rest offset in the glb over Unity's
const hips = pairs.find((p) => p.name === scaleBone);
const uh = baked.rest[hips.i], gh = hips.node.getTranslation();
const scale = Math.hypot(...gh) / Math.hypot(uh[0], uh[1], uh[2]);
for (const p of pairs) {
  const u = baked.rest[p.i];
  p.uRestQ = flipQ(u.slice(3)); p.uRestP = flipP(u.slice(0, 3)).map((v) => v * scale);
  p.gRestQ = p.node.getRotation(); p.gRestP = p.node.getTranslation();
  const par = parentPair(p);
  p.pfix = par ? par.fix : [0, 0, 0, 1];
  // g_rest = Fp⁻¹ · u_rest · F  →  F = u_rest⁻¹ · Fp · g_rest
  p.fix = mul(mul(inv(p.uRestQ), p.pfix), p.gRestQ);
  p.boneFix = p.fix;
}
// the scale bone and everything under it: one frame (the scale bone's F), the nodes above it keep their own
const under = (p) => { for (let q = p; q; q = parentPair(q)) if (q === hips) return true; return false; };
const setFrames = (one) => { for (const p of pairs) { p.fix = one && under(p) ? hips.boneFix : p.boneFix; const par = parentPair(p); p.pfix = par ? par.fix : [0, 0, 0, 1]; } };
// each way's error: the rest offsets' mismatch (a bone's offset from its parent, in the parent's frame), summed
const restError = () => pairs.reduce((sum, p) => { const pr = rot(inv(p.pfix), p.uRestP); return sum + Math.hypot(...pr.map((v, k) => v - p.gRestP[k])); }, 0);
setFrames(false); const boneErr = restError();
setFrames(true); const oneErr = restError();
const useOne = frameMode === "one" || (frameMode === "auto" && oneErr < boneErr * 0.5 && boneErr > 0.02 * Math.hypot(...gh));
setFrames(useOne);
console.log(`[inject-clips] frames: ${useOne ? `one for the whole body (${scaleBone}'s)` : "each bone's own"}${frameMode === "auto" ? "" : ` (--frame ${frameMode})`}; rest offsets off by ${boneErr.toFixed(3)} per bone's own, ${oneErr.toFixed(3)} with one frame`);
if (useOne && frameMode === "auto") console.log(`[inject-clips] Unity's rest is another pose than the glb's (a prefab's default, e.g. a T-pose): its turns are not put on the bones (--frame bone to keep them)`);
if (check) {
  console.log(`scale ${scale.toFixed(4)}; ${pairs.length} of ${baked.nodes.length} Unity transforms in the glb`);
  for (const p of pairs) { const pr = rot(inv(p.pfix), p.uRestP); console.log(p.name.padEnd(22), "frame offset", angle(p.boneFix, [0, 0, 0, 1]).toFixed(2) + "°", "used", angle(p.fix, [0, 0, 0, 1]).toFixed(2) + "°", "rest pos diff (parent frame)", Math.hypot(...pr.map((v, k) => v - p.gRestP[k])).toFixed(4)); }
}

const buffer = root.listBuffers()[0];
for (const [clipName, clip] of Object.entries(baked.clips)) {
  if (only && !only.includes(clipName)) continue;
  const name = rename[clipName] ?? clipName;
  for (const a of root.listAnimations()) if (a.getName() === name) a.dispose();
  const anim = doc.createAnimation(name);
  const times = doc.createAccessor().setType("SCALAR").setArray(new Float32Array(clip.frames.map((_, f) => f / clip.fps))).setBuffer(buffer);
  for (const p of pairs) {
    const qs = new Float32Array(clip.frames.length * 4), ps = new Float32Array(clip.frames.length * 3);
    let moves = false;
    clip.frames.forEach((fr, f) => {
      const u = fr[p.i];
      const q = mul(mul(inv(p.pfix), flipQ(u.slice(3))), p.fix);
      qs.set(q, f * 4);
      const d = rot(inv(p.pfix), flipP(u.slice(0, 3)).map((v, k) => v * scale - p.uRestP[k]));
      const pos = p.gRestP.map((v, k) => v + d[k]);
      ps.set(pos, f * 3);
      if (Math.hypot(...d) > 1e-4) moves = true;
    });
    const add = (path, arr, type) => {
      const s = doc.createAnimationSampler().setInput(times).setOutput(doc.createAccessor().setType(type).setArray(arr).setBuffer(buffer)).setInterpolation("LINEAR");
      anim.addSampler(s).addChannel(doc.createAnimationChannel().setTargetNode(p.node).setTargetPath(path).setSampler(s));
    };
    add("rotation", qs, "VEC4");
    if (moves) add("translation", ps, "VEC3");
  }
  // a clip in which nothing turns was sampled on transforms its paths do not reach (009 M4a: a prefab renamed the FBX's
  // armature, so the bake of the bare FBX came out frozen and the bears slid): say so loudly
  const turn = Math.max(...pairs.map((p) => Math.max(...clip.frames.map((fr) => angle(fr[p.i].slice(3), clip.frames[0][p.i].slice(3))))));
  console.log(`[inject-clips] ${name}: ${clip.frames.length} frames, ${pairs.length} nodes, largest turn ${turn.toFixed(1)}°`);
  if (turn < 0.5) console.warn(`[inject-clips] WARNING ${name}: no bone moves; were the clips sampled on the object they were authored for?`);
}
if (!check) await io.write(glbPath, doc);
