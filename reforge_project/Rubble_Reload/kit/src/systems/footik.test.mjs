// footik.test.mjs — Foot IK on the ground (systems/footik.ts, 2026-12-04, Tyler: "có cách nào để phần chân luôn tracking
// được mặt đất không?"): a pair of legs of TransformNodes named as Mixamo's (the starter's mannequin) on a NullEngine
// scene; the ground a function. On flat ground nothing moves; a foot over a step is lifted onto it, keeping its turn,
// the knee bent forward; a foot over lower ground is let down and the hips lowered; a rig file's IK feet only; in the air
// it fades out; frames with no animation writing the bones do not add up. usage: node --test kit/src/systems/footik.test.mjs
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const made = [];
after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });
const HERE = import.meta.dirname, KIT = path.resolve(HERE, "../..");
const nodePaths = [path.join(KIT, "starter/node_modules"), path.join(KIT, "../node_modules"), path.join(KIT, "node_modules")].filter((p) => fs.existsSync(path.join(p, "@babylonjs/core")));
const esbuild = createRequire(path.join(KIT, "package.json"))("esbuild");

let B;
before(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pk-footik-")); made.push(dir);
  const file = path.join(dir, "footik.mjs");
  const entry = [
    `export { Vector3, Quaternion } from "@babylonjs/core/Maths/math.vector";`,
    `export { NullEngine } from "@babylonjs/core/Engines/nullEngine";`,
    `export { Scene } from "@babylonjs/core/scene";`,
    `export { TransformNode } from "@babylonjs/core/Meshes/transformNode";`,
    `export { FootIK } from "${path.join(KIT, "src/systems/footik.ts")}";`,
  ].join("\n");
  await esbuild.build({ stdin: { contents: entry, resolveDir: KIT, loader: "ts" }, bundle: true, format: "esm", platform: "node", outfile: file, nodePaths, logLevel: "error" });
  B = await import(file);
});

/** a character: its object at the origin, hips 1 u up, each leg a thigh and a shin of 0.45, the ankle 0.1 u above the
 * ground, the toe 0.12 ahead; the knees a little forward (bent the way a knee bends) */
function rig() {
  const { NullEngine, Scene, TransformNode, Vector3, Quaternion } = B;
  const scene = new Scene(new NullEngine());
  const node = (name, parent, p) => { const n = new TransformNode(name, scene); n.parent = parent; n.position = new Vector3(...p); n.rotationQuaternion = Quaternion.Identity(); return n; };
  const model = node("Mannequin", null, [0, 0, 0]);
  const hips = node("Hips", model, [0, 1, 0]);
  node("Spine", hips, [0, 0.2, 0]);
  const leg = (s, x) => {
    const up = node(`${s}UpLeg`, hips, [x, -0.05, 0]), mid = node(`${s}Leg`, up, [0, -0.42, 0.03]), foot = node(`${s}Foot`, mid, [0, -0.43, -0.03]);
    node(`${s}ToeBase`, foot, [0, -0.08, 0.12]);
    return { up, mid, foot };
  };
  return { scene, model, hips, L: leg("Left", 0.1), R: leg("Right", -0.1) };
}
const at = (n) => { n.computeWorldMatrix(true); return n.getAbsolutePosition().clone(); };
const run = (ik, frames = 10) => { for (let i = 0; i < frames; i++) ik.update(1 / 30); };
const world = (r) => { r.model.getDescendants(false).forEach((n) => n.computeWorldMatrix(true)); };

test("finds both legs of a Mixamo-named rig and the hips", () => {
  const r = rig(), ik = new B.FootIK(r.model, { heightAt: () => 0 });
  assert.deepEqual(ik.legs.map((l) => [l.side, l.up.name, l.mid.name, l.foot.name, l.toe?.name]), [["left", "LeftUpLeg", "LeftLeg", "LeftFoot", "LeftToeBase"], ["right", "RightUpLeg", "RightLeg", "RightFoot", "RightToeBase"]]);
  assert.equal(ik.hips?.name, "Hips");
});

test("flat ground: the animation's feet stay where they are", () => {
  const r = rig(); world(r);
  const l0 = at(r.L.foot), r0 = at(r.R.foot);
  const ik = new B.FootIK(r.model, { heightAt: () => 0 }); run(ik);
  assert.ok(at(r.L.foot).subtract(l0).length() < 1e-6 && at(r.R.foot).subtract(r0).length() < 1e-6);
  assert.equal(ik.last.drop, 0);
});

test("a step under the left foot: lifted onto it, keeping its turn, the knee bent forward; the right foot left alone", () => {
  const r = rig(); world(r);
  const l0 = at(r.L.foot), r0 = at(r.R.foot), k0 = at(r.L.mid), q0 = r.L.foot.absoluteRotationQuaternion.clone();
  const ik = new B.FootIK(r.model, { heightAt: (x) => (x > 0.05 ? 0.25 : 0) }); run(ik);
  const l1 = at(r.L.foot);
  assert.ok(Math.abs(l1.y - (l0.y + 0.25)) < 1e-3, `the left ankle 0.25 up (${l1.y})`);
  assert.ok(Math.hypot(l1.x - l0.x, l1.z - l0.z) < 1e-3, "straight up, not slid");
  assert.ok(at(r.R.foot).subtract(r0).length() < 1e-6, "the right foot as animated");
  assert.ok(at(r.L.mid).z > k0.z + 0.05, "the knee comes forward");
  r.L.foot.computeWorldMatrix(true);
  assert.ok(Math.abs(B.Quaternion.Dot(r.L.foot.absoluteRotationQuaternion, q0)) > 0.9999, "the foot keeps its turn");
});

test("lower ground under the right foot: the hips lowered and the right foot let down, the left foot kept on its ground", () => {
  const r = rig(); world(r);
  const l0 = at(r.L.foot), r0 = at(r.R.foot), h0 = at(r.hips);
  const ik = new B.FootIK(r.model, { heightAt: (x) => (x < -0.05 ? -0.2 : 0) }); run(ik, 20);
  assert.ok(Math.abs(at(r.hips).y - (h0.y - 0.2)) < 2e-3, `the hips 0.2 down (${at(r.hips).y})`);
  assert.ok(Math.abs(at(r.R.foot).y - (r0.y - 0.2)) < 2e-3, "the right foot down to its ground");
  assert.ok(Math.abs(at(r.L.foot).y - l0.y) < 2e-3, "the left foot still on its own");
});

test("frames with no animation writing the bones do not add up (each frame starts from the animation's pose)", () => {
  const r = rig(), ik = new B.FootIK(r.model, { heightAt: (x) => (x > 0.05 ? 0.25 : x < -0.05 ? -0.1 : 0) });
  run(ik, 10); const a = at(r.L.foot), h = at(r.hips);
  run(ik, 30);
  assert.ok(at(r.L.foot).subtract(a).length() < 1e-4 && at(r.hips).subtract(h).length() < 1e-4);
});

test("in the air it fades out to the animation's pose; a rig file's IK feet only", () => {
  const r = rig(); world(r);
  const l0 = at(r.L.foot);
  let air = false;
  const ik = new B.FootIK(r.model, { heightAt: (x) => (x > 0.05 ? 0.25 : 0), grounded: () => !air }); run(ik);
  assert.ok(at(r.L.foot).y > l0.y + 0.2);
  air = true; run(ik, 6);
  assert.equal(ik.last.fade, 0);
  assert.ok(at(r.L.foot).subtract(l0).length() < 1e-6, "back to the animation's pose");
  const r2 = rig(); world(r2);
  const ik2 = new B.FootIK(r2.model, { heightAt: () => 0.25, rig: { version: 1, humanoid: {}, ik: ["RightFoot"] } });
  assert.deepEqual(ik2.legs.map((l) => l.side), ["right"]);
});

test("a slope: the foot turned about its ankle to lie along it, its toe as far above the slope as above flat ground", () => {
  const r = rig(); world(r);
  const toe = r.L.foot.getChildren()[0], ankle0 = at(r.L.foot), toe0 = at(toe), above0 = toe0.y; // (the floor at 0)
  // the left half of the ground rises 0.3 u a unit toward +z (about 16.7°)
  const n = { x: 0, y: 1, z: -0.3 }, len = Math.hypot(n.y, n.z);
  const surf = (x, z) => (x > 0.05 ? { y: 0.3 * z, normal: { x: 0, y: n.y / len, z: n.z / len } } : { y: 0, normal: { x: 0, y: 1, z: 0 } });
  const ik = new B.FootIK(r.model, { heightAt: (x, z) => surf(x, z).y, surfaceAt: (x, z) => surf(x, z) }); run(ik, 20);
  const up = B.Vector3.TransformNormal(new B.Vector3(0, 1, 0), r.L.foot.getWorldMatrix()).normalize();
  assert.ok(B.Vector3.Dot(up, new B.Vector3(0, n.y / len, n.z / len)) > 0.999, `the foot's up along the slope's normal (${up})`);
  assert.ok(Math.abs(ik.last.tilts.left - (Math.atan(0.3) * 180) / Math.PI) < 0.2, `tilted ${ik.last.tilts.left}°`);
  assert.equal(ik.last.tilts.right, 0, "the right foot on flat ground: level");
  assert.ok(Math.abs(at(r.L.foot).y - ankle0.y) < 1e-3, "the ankle on the slope where it is (the ground under it at 0)");
  const t = at(toe), above = (t.y - 0.3 * t.z) * Math.cos(Math.atan(0.3));
  assert.ok(Math.abs(above - above0) < 0.01, `the toe ${above.toFixed(3)} above the slope (flat ${above0.toFixed(3)})`);
});

test("a stair's tread is level: no tilt on stairs; a slope steeper than Max Tilt turned only that far", () => {
  const r = rig(); world(r);
  const ik = new B.FootIK(r.model, { heightAt: (x) => (x > 0.05 ? 0.25 : 0), surfaceAt: (x) => ({ y: x > 0.05 ? 0.25 : 0, normal: { x: 0, y: 1, z: 0 } }) }); run(ik);
  assert.equal(ik.last.tilts.left, 0); assert.ok(ik.last.lifts.left > 0.24);
  const r2 = rig(); world(r2);
  const s = Math.sin(Math.PI / 3), c = Math.cos(Math.PI / 3); // a 60° slope
  const ik2 = new B.FootIK(r2.model, { heightAt: () => 0, surfaceAt: () => ({ y: 0, normal: { x: s, y: c, z: 0 } }), maxTilt: 30 }); run(ik2, 30);
  assert.ok(Math.abs(ik2.last.tilts.left - 30) < 0.2 && Math.abs(ik2.last.tilts.right - 30) < 0.2, JSON.stringify(ik2.last.tilts));
});
