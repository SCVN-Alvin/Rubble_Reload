// camera.test.mjs — the kit's follow camera, orthographic by default and perspective where the reference playable is
// (D-127: Smash Down's level front view, Captain of Space, Snake Clash 027/043, Crab Life 001, Dino 003/008). The camera
// and lighting modules are bundled with esbuild and run on Babylon's NullEngine.
// usage: node --test kit/src/scene/camera.test.mjs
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
// Babylon from the starter's install (in this repo) or a project's own (kit/ inside a project)
const nodePaths = [path.join(KIT, "starter/node_modules"), path.join(KIT, "../node_modules"), path.join(KIT, "node_modules")].filter((p) => fs.existsSync(path.join(p, "@babylonjs/core")));
const esbuild = createRequire(path.join(KIT, "package.json"))("esbuild");

const entry = `
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { Camera } from "@babylonjs/core/Cameras/camera";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { GameCamera } from "${path.join(KIT, "src/scene/camera.ts")}";
import { Lighting } from "${path.join(KIT, "src/scene/lighting.ts")}";
export function run() {
  const scene = new Scene(new NullEngine());
  const sizes = { portrait: 12, landscape: 9, follow: 20 };
  const out = {};
  const ortho = new GameCamera(scene, [45, 45, 0], sizes);
  ortho.target.set(1, 0, 2); ortho.resize(540, 960); ortho.update();
  out.ortho = { mode: ortho.camera.mode === Camera.ORTHOGRAPHIC_CAMERA, top: ortho.camera.orthoTop, dist: Vector3.Distance(ortho.camera.position, ortho.target) };
  const persp = new GameCamera(scene, [30, 0, 0], sizes, { fov: 40, fovLandscape: 48 });
  persp.target.set(0, 0, 0); persp.resize(540, 960); persp.update();
  const pd = Vector3.Distance(persp.camera.position, persp.target);
  out.persp = { mode: persp.camera.mode === Camera.PERSPECTIVE_CAMERA, fov: persp.camera.fov * 180 / Math.PI, dist: pd, top: persp.camera.orthoTop };
  persp.setZoom(6); persp.update();
  out.zoomDist = Vector3.Distance(persp.camera.position, persp.target);
  persp.setZoom(0); persp.resize(960, 540); persp.update();
  out.land = { fov: persp.camera.fov * 180 / Math.PI, dist: Vector3.Distance(persp.camera.position, persp.target) };
  // a level front view (Smash Down: pitch 1.28°): the shadow fit stays finite and covers the target
  const front = new GameCamera(scene, [1.28, 0, 0], { portrait: 3, landscape: 3, follow: 7 }, { fov: 22.5 });
  front.target.set(0, 1, 0); front.resize(540, 960); front.update();
  const render = { colorSpace: "linear", ambient: { sky: [1, 1, 1], equator: [1, 1, 1], ground: [1, 1, 1], intensity: 1 }, sky: { tint: [1, 1, 1], ground: [1, 1, 1], exposure: 1, atmosphere: 1 },
    light: { euler: [50, -30, 0], color: [1, 1, 1], intensity: 1, shadowStrength: 0.7, shadowBias: 0.05, shadowNormalBias: 0.4 }, camera: { euler: [1.28, 0, 0], pos: [0, 0, 0], bg: [0, 0, 0], near: 0.3, far: 1000 } };
  const lighting = new Lighting(scene, render);
  lighting.update(front.camera, front.distance);
  const l = lighting.light;
  out.shadow = [l.orthoLeft, l.orthoRight, l.orthoBottom, l.orthoTop];
  // (the review of 2026-12-03) a Cinemachine Camera's rotation handed back: the camera looks along its own euler angle again
  const cine = new GameCamera(scene, [45, 45, 0], sizes);
  cine.target.set(0, 0, 0); cine.resize(540, 960); cine.update();
  const own = cine.forward.clone();
  cine.setRotation(Quaternion.FromEulerAngles(Math.PI / 2, 0, 0)); cine.update(); // (straight down)
  const down = cine.forward.clone();
  cine.setRotation(null); cine.update();
  cine.camera.computeWorldMatrix(); const looks = cine.camera.getDirection(Vector3.Forward()), toT = cine.target.subtract(cine.camera.position).normalize();
  out.cine = { looks: Vector3.Distance(looks, toT), down: [down.x, down.y, down.z], back: Vector3.Distance(cine.forward, own), centred: Vector3.Distance(cine.camera.position.add(cine.forward.scale(Vector3.Distance(cine.camera.position, cine.target))), cine.target) };
  return out;
}`;

let r;
test("bundles the camera and lighting on Babylon's NullEngine", async () => {
  assert.ok(nodePaths.length, "Babylon is installed (the starter's yarn install)");
  const dir = mkTemp(path.join(os.tmpdir(), "pk-camera-"));
  const file = path.join(dir, "bundle.mjs");
  await esbuild.build({ stdin: { contents: entry, resolveDir: KIT, loader: "ts" }, bundle: true, format: "esm", platform: "node", outfile: file, nodePaths, logLevel: "error" });
  r = (await import(file)).run();
});

test("orthographic by default, exactly as before: size as the half height, the follow distance plus clearance", () => {
  assert.equal(r.ortho.mode, true);
  assert.ok(Math.abs(r.ortho.top - 12) < 1e-6, `orthoTop ${r.ortho.top}`);
  assert.ok(Math.abs(r.ortho.dist - 80) < 1e-6, `distance ${r.ortho.dist}`);
});

test("perspective: the reference's field of view, standing back so the view's half height at the target is the size", () => {
  assert.equal(r.persp.mode, true);
  assert.ok(Math.abs(r.persp.fov - 40) < 1e-6, `fov ${r.persp.fov}`);
  const want = 12 / Math.tan((20 * Math.PI) / 180);
  assert.ok(Math.abs(r.persp.dist - want) < 1e-3, `distance ${r.persp.dist} (want ${want})`);
  assert.ok(Math.abs(r.persp.top - 12) < 1e-6, "orthoTop still the size (the world labels' scale reads it)");
});

test("perspective: a zoom widens the view by standing further back; landscape takes its own field of view", () => {
  const base = 12 / Math.tan((20 * Math.PI) / 180);
  assert.ok(Math.abs(r.zoomDist - base * 18 / 12) < 1e-3, `zoomed distance ${r.zoomDist}`);
  assert.ok(Math.abs(r.land.fov - 48) < 1e-6, `landscape fov ${r.land.fov}`);
  assert.ok(Math.abs(r.land.dist - 9 / Math.tan((24 * Math.PI) / 180)) < 1e-3, `landscape distance ${r.land.dist}`);
});

test("perspective: the shadow fit follows the view's corner rays, as far as twice the camera's distance", () => {
  for (const v of r.shadow) assert.ok(Number.isFinite(v), `shadow bounds ${r.shadow}`);
  const w = r.shadow[1] - r.shadow[0], h = r.shadow[3] - r.shadow[2];
  console.log(`shadow box ${w.toFixed(1)} × ${h.toFixed(1)}`);
  // the table and its tower stand ≈ 8 m wide at 7.6 m: a box tens of times larger spreads the shadow map too thin
  assert.ok(w > 4 && w < 40 && h > 4 && h < 40, `shadow box ${w.toFixed(1)} × ${h.toFixed(1)}`);
});

test("a Cinemachine rotation handed back: forward is the euler angle's again, the target in the middle (the review of 2026-12-03)", () => {
  assert.ok(r.cine.down[1] < -0.99, `down ${r.cine.down}`);
  assert.ok(r.cine.back < 1e-6, `forward back to its own: off by ${r.cine.back}`);
  assert.ok(r.cine.centred < 1e-3, `the target off the view's middle by ${r.cine.centred}`);
  assert.ok(r.cine.looks < 1e-3, `the camera does not look at its target: off by ${r.cine.looks}`);
});
