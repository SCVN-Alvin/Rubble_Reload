// retarget.test.mjs — Retarget from another character (editor/retarget.ts): a clip of one humanoid played on another of
// other proportions (legs 1.5 × longer, a longer thigh), other bone names (Mixamo's), another rest pose (a T-pose against
// an A-pose), another facing (−Z), a mirrored armature and another place and turn in the scene. Bundled with esbuild and
// run on Babylon's NullEngine.
// usage: node --test kit/src/editor/retarget.test.mjs
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

// every temp folder this file makes is removed when its tests end (tests clean up this Mac, D-146)
const made = [];
const mkTemp = (prefix) => { const d = fs.mkdtempSync(prefix); made.push(d); return d; };
after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });

const HERE = import.meta.dirname;
const KIT = path.resolve(HERE, "../..");
const nodePaths = [path.join(KIT, "starter/node_modules"), path.join(KIT, "../node_modules"), path.join(KIT, "node_modules")].filter((p) => fs.existsSync(path.join(p, "@babylonjs/core")));
const esbuild = createRequire(path.join(KIT, "package.json"))("esbuild");

const entry = `
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { retarget, pairBones } from "${path.join(KIT, "src/editor/retarget.ts")}";
import { mapHumanoid, readName } from "${path.join(KIT, "src/scene/humanoid.ts")}";
export function run() {
  const scene = new Scene(new NullEngine());
  const D = Math.PI / 180;
  // a character: its object, an armature, its bones placed in the character's own space (x right, y up, z its facing)
  const make = (name, o) => {
    const root = new TransformNode(name, scene); root.position = o.at; root.rotationQuaternion = Quaternion.RotationAxis(Vector3.Up(), o.yaw * D);
    const arm = new TransformNode("Armature", scene); arm.parent = root; arm.scaling = o.mirror ? new Vector3(-1, 1, 1) : new Vector3(1, 1, 1); arm.rotationQuaternion = Quaternion.Identity();
    const f = o.facing; // +1: the character faces +z, −1: −z (its left is then +x)
    const P = (x, y, z) => new Vector3(x * f * (o.mirror ? -1 : 1), y, z * f); // a place in the armature's space
    const bones = [], byName = new Map();
    const add = (n, parent, at) => { const t = new TransformNode(o.pre + n, scene); t.parent = parent === null ? arm : byName.get(parent); t.rotationQuaternion = Quaternion.Identity();
      const pw = parent === null ? new Vector3(0, 0, 0) : byName.get(parent).__at; t.position = P(at.x - pw.x, at.y - pw.y, at.z - pw.z); t.__at = at; byName.set(n, t);
      bones.push({ name: t.name, parent: parent === null ? -1 : bones.findIndex((b) => b.name === o.pre + parent), node: t }); return t; };
    const h = o.hips, th = o.thigh, sh = o.shin, a = o.armDown * D, ua = 0.3, fa = 0.28;
    add("Hips", null, new Vector3(0, h, 0)); add("Spine", "Hips", new Vector3(0, h + 0.2, 0)); add("Neck", "Spine", new Vector3(0, h + 0.5, 0)); add("Head", "Neck", new Vector3(0, h + 0.6, 0));
    for (const [s, sx] of [["Left", -1], ["Right", 1]]) {
      add(s + "Arm", "Spine", new Vector3(sx * 0.2, h + 0.45, 0));
      add(s + "ForeArm", s + "Arm", new Vector3(sx * (0.2 + ua * Math.cos(a)), h + 0.45 - ua * Math.sin(a), 0));
      add(s + "Hand", s + "ForeArm", new Vector3(sx * (0.2 + (ua + fa) * Math.cos(a)), h + 0.45 - (ua + fa) * Math.sin(a), 0));
      for (const [fi, fz] of (o.fingers ?? ["Index"]).map((f, k) => [f, 0.02 - k * 0.02])) {
        let prev = s + "Hand", base = byName.get(prev).__at;
        for (const j of [1, 2, 3]) { const p = new Vector3(base.x + sx * 0.04 * j * Math.cos(a), base.y - 0.04 * j * Math.sin(a), fz); add(s + "Hand" + fi + j, prev, p); prev = s + "Hand" + fi + j; }
      }
      add(s + "UpLeg", "Hips", new Vector3(sx * 0.1, h, 0)); add(s + "Leg", s + "UpLeg", new Vector3(sx * 0.1, h - th, 0));
      add(s + "Foot", s + "Leg", new Vector3(sx * 0.1, h - th - sh, 0)); add(s + "ToeBase", s + "Foot", new Vector3(sx * 0.1, h - th - sh, 0.1));
    }
    for (const b of bones) b.rest = { pos: b.node.position.clone(), rot: b.node.rotationQuaternion.clone() };
    const fwd = Vector3.TransformNormal(new Vector3(0, 0, f), root.computeWorldMatrix(true)).normalize();
    return { root, bones, byName, fwd, pre: o.pre };
  };
  // the source: plain names, an A-pose (arms 45° down), legs 0.45 + 0.45, facing +z, at the origin
  const S = make("Src", { at: new Vector3(0, 0, 0), yaw: 0, mirror: false, facing: 1, pre: "", hips: 1.0, thigh: 0.45, shin: 0.45, armDown: 45 });
  // the destination: Mixamo's names, a T-pose, legs 0.9 + 0.45 (1.5 ×), facing −z, mirrored, elsewhere and turned 90°
  const T = make("Dst", { at: new Vector3(5, 0, -3), yaw: 90, mirror: true, facing: -1, pre: "mixamorig:", hips: 1.45, thigh: 0.9, shin: 0.45, armDown: 0, fingers: ["Index", "Middle"] });
  const sk = (c) => c.bones.map((b) => ({ name: b.name, parent: b.parent }));
  const rs = mapHumanoid(sk(S)), rd = mapHumanoid(sk(T));
  const { pairs, child, copied } = pairBones(sk(S), sk(T), rs.roles, rd.roles, (n) => { const r = readName(n); return (r.side ?? "") + ":" + r.body; });
  const W = (n) => { n.computeWorldMatrix(true); return n.getAbsolutePosition().clone(); };
  const dir = (c, a, b) => { for (const x of c.bones) x.node.computeWorldMatrix(true); return W(c.byName.get(b)).subtract(W(c.byName.get(a))); };
  // the source's clip: at its end the left thigh 30° forward and the knee bent 40° (the shin 10° back), the right leg
  // lifted (thigh 0, shin 60° back), the left forearm bent 50° forward, the hips 0.0671 down (the left foot on the ground)
  const turnTo = (n, restDir, to) => { const q = new Quaternion(); Quaternion.FromUnitVectorsToRef(restDir.normalizeToNew(), to.normalizeToNew(), q); n.rotationQuaternion = q; };
  const sag = (deg) => new Vector3(0, -Math.cos(deg * D), Math.sin(deg * D));
  const pose = (t) => {
    for (const b of S.bones) { b.node.position.copyFrom(b.rest.pos); b.node.rotationQuaternion = b.rest.rot.clone(); }
    const k = t; // 0 → 1
    turnTo(S.byName.get("LeftUpLeg"), new Vector3(0, -1, 0), sag(30 * k));
    S.byName.get("LeftUpLeg").computeWorldMatrix(true);
    // the shin's own turn: from the thigh's direction to 10° back (in the thigh's space: the parent turned 30°)
    turnTo(S.byName.get("LeftLeg"), new Vector3(0, -1, 0), sag(-40 * k));
    turnTo(S.byName.get("RightLeg"), new Vector3(0, -1, 0), sag(-60 * k));
    const ua = new Vector3(-Math.cos(45 * D), -Math.sin(45 * D), 0), fa = ua.scale(Math.cos(50 * D * k)).add(new Vector3(0, 0, Math.sin(50 * D * k)));
    turnTo(S.byName.get("LeftForeArm"), ua, fa);
    S.byName.get("Hips").position.y = 1.0 - 0.0671 * k;
  };
  const ang = (a, b) => Math.acos(Math.max(-1, Math.min(1, Vector3.Dot(a.normalizeToNew(), b.normalizeToNew())))) / D;
  const sagOf = (c, v) => Math.atan2(Vector3.Dot(v, c.fwd), -v.y) / D;
  const lowest = (c, rest) => Math.min(...["LeftFoot", "LeftToeBase", "RightFoot", "RightToeBase"].map((n) => W(c.byName.get(n)).y - rest[n]));
  const restY = (c) => Object.fromEntries(["LeftFoot", "LeftToeBase", "RightFoot", "RightToeBase"].map((n) => [n, W(c.byName.get(n)).y]));
  const ry = restY(T), sry = restY(S);
  const input = (keepFeet, feetIK = false) => ({
    srcRoot: S.root, dstRoot: T.root,
    pairs: pairs.map(([d, s]) => ({ src: S.bones[s].node, dst: T.bones[d].node, path: T.bones[d].name, ...(child.has(d) ? { child: { src: S.bones[pairs.find(([x]) => x === child.get(d))[1]].node, dst: T.bones[child.get(d)].node } } : {}) })),
    get hips() { return this.pairs.find((p) => p.dst.name === "mixamorig:Hips"); },
    legs: ["Left", "Right"].map((s) => ({ src: ["UpLeg", "Leg", "Foot"].map((n) => S.byName.get(s + n)), dst: ["UpLeg", "Leg", "Foot"].map((n) => T.byName.get(s + n)) })),
    feet: ["Left", "Right"].map((s) => ({ src: ["Foot", "ToeBase"].map((n) => S.byName.get(s + n)), dst: ["Foot", "ToeBase"].map((n) => T.byName.get(s + n)) })),
    pose, length: 1, fps: 10, keepFeet, feetIK,
  });
  const restAll = () => { for (const c of [S, T]) for (const b of c.bones) { b.node.position.copyFrom(b.rest.pos); b.node.rotationQuaternion = b.rest.rot.clone(); } };
  const out = { paired: pairs.length, of: T.bones.length, copied: copied.map((i) => T.bones[i].name) };
  // a foot's place from the hips, along the character's facing and up from its rest height
  const footOff = (c, side, restFootY) => { const f = W(c.byName.get(side + "Foot")), hp = W(c.byName.get("Hips")); return { fwd: Vector3.Dot(f.subtract(hp), c.fwd), up: f.y - restFootY }; };
  const rfS = { Left: W(S.byName.get("LeftFoot")).y, Right: W(S.byName.get("RightFoot")).y }, rfT = { Left: W(T.byName.get("LeftFoot")).y, Right: W(T.byName.get("RightFoot")).y };
  restAll();
  { const r = retarget(input(true, true)); const d = { L: footOff(T, "Left", rfT.Left), R: footOff(T, "Right", rfT.Right) }; pose(1); const s = { L: footOff(S, "Left", rfS.Left), R: footOff(S, "Right", rfS.Right) }; out.ik = { scale: r.scale, d, s }; }
  for (const keep of [false, true]) {
    restAll();
    const r = retarget(input(keep)); // the destination is left posed at the clip's last frame
    const m = {
      scale: r.scale, turned: r.turned, frames: r.frames, tracks: r.tracks.length,
      thigh: sagOf(T, dir(T, "LeftUpLeg", "LeftLeg")), knee: ang(dir(T, "LeftUpLeg", "LeftLeg"), dir(T, "LeftLeg", "LeftFoot")),
      elbow: ang(dir(T, "LeftArm", "LeftForeArm"), dir(T, "LeftForeArm", "LeftHand")),
      armDown: Math.asin(-dir(T, "LeftArm", "LeftForeArm").normalize().y) / D,
      lowest: lowest(T, ry),
    };
    pose(1); m.srcLowest = lowest(S, sry);
    m.srcThigh = sagOf(S, dir(S, "LeftUpLeg", "LeftLeg")); m.srcKnee = ang(dir(S, "LeftUpLeg", "LeftLeg"), dir(S, "LeftLeg", "LeftFoot"));
    out[keep ? "keep" : "free"] = m;
  }
  return out;
}
`;

function bundle() {
  const dir = mkTemp(path.join(os.tmpdir(), "pk-retarget-")), file = path.join(dir, "entry.mjs");
  fs.writeFileSync(file, entry);
  const out = path.join(dir, "out.mjs");
  esbuild.buildSync({ entryPoints: [file], bundle: true, format: "esm", platform: "node", outfile: out, nodePaths, logLevel: "error" });
  return out;
}

test("a clip retargeted onto a humanoid of other proportions, names, rest pose, facing and mirroring", async () => {
  const { run } = await import(bundle());
  const r = run();
  assert.equal(r.paired, r.of, "every bone paired (by part, by name, or a missing finger as its neighbour)");
  assert.deepEqual(r.copied, ["mixamorig:LeftHandMiddle1", "mixamorig:LeftHandMiddle2", "mixamorig:LeftHandMiddle3", "mixamorig:RightHandMiddle1", "mixamorig:RightHandMiddle2", "mixamorig:RightHandMiddle3"], "the middle fingers turn as the index");
  // the feet's IK: each foot as far ahead of the hips and as high over its rest as the source's, × 1.5 (the legs' ratio)
  for (const k of ["L", "R"]) {
    assert.ok(Math.abs(r.ik.d[k].fwd - r.ik.s[k].fwd * 1.5) < 2e-3, `${k} foot ahead: ${r.ik.d[k].fwd} against ${r.ik.s[k].fwd} × 1.5`);
    assert.ok(Math.abs(r.ik.d[k].up - r.ik.s[k].up * 1.5) < 2e-3, `${k} foot up: ${r.ik.d[k].up} against ${r.ik.s[k].up} × 1.5`);
  }
  for (const m of [r.free, r.keep]) {
    assert.ok(Math.abs(m.scale - 1.5) < 1e-6, `the legs' ratio: ${m.scale}`);
    assert.equal(m.turned === 180 || m.turned === -180, true, `the facing turned: ${m.turned}`);
    assert.equal(m.frames, 11);
    assert.ok(Math.abs(m.thigh - m.srcThigh) < 0.1 && Math.abs(m.thigh - 30) < 0.1, `the thigh 30° forward: ${m.thigh}`);
    assert.ok(Math.abs(m.knee - m.srcKnee) < 0.1 && Math.abs(m.knee - 40) < 0.1, `the knee 40°: ${m.knee}`);
    assert.ok(Math.abs(m.elbow - 50) < 0.1, `the elbow 50°: ${m.elbow}`);
    assert.ok(Math.abs(m.armDown - 45) < 0.1, `the T-posed arm down as the A-pose's: ${m.armDown}`);
  }
  // the source's left foot stays on the ground (its lowest point, the toes, as far as it is)
  assert.ok(Math.abs(r.keep.lowest - r.keep.srcLowest * 1.5) < 1e-4, `the feet kept: ${r.keep.lowest} against ${r.keep.srcLowest} × 1.5`);
  // without it, the hips' drop scaled by the legs' length is short of what the longer thigh's bend lifts: the foot floats
  assert.ok(r.free.lowest > r.keep.lowest + 0.02, `the feet not kept: ${r.free.lowest}`);
});
