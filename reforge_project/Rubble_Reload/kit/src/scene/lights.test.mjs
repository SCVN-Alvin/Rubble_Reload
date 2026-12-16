// lights.test.mjs — which Point / Spot lights light a mesh (scene/lights.ts choose, the review of 2026-12-03): a mesh drawn
// as copies (instances, thin instances: the World's hidden masters, an item stack's) is bound once for all its copies, its
// own box a master's elsewhere, so every lit light counts for it, brightest first; a single mesh still takes only the
// lights that reach its box. usage: node --test kit/src/scene/lights.test.mjs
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

let L;
before(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pk-lights-")); made.push(dir);
  const file = path.join(dir, "lights.mjs");
  await esbuild.build({ stdin: { contents: `export * from "${path.join(KIT, "src/scene/lights.ts")}";`, resolveDir: KIT, loader: "ts" }, bundle: true, format: "esm", platform: "node", outfile: file, nodePaths, logLevel: "error" });
  L = await import(file);
});

const V = (x, y, z) => ({ x, y, z });
const node = (name, at) => ({ name, getAbsolutePosition: () => V(...at), isEnabled: () => true });
/** a mesh whose world box spans min … max; `o`: Babylon's instance flags, enabled or not */
const mesh = (min, max, o = {}) => ({ getBoundingInfo: () => ({ boundingBox: { minimumWorld: V(...min), maximumWorld: V(...max) } }), isEnabled: () => o.enabled ?? true, hasInstances: o.instances ?? false, hasThinInstances: o.thin ?? false });

test("a lamp by repeated props lights their copies; a single far mesh stays unlit by it", () => {
  const lamp = L.addLight(node("Lamp", [20, 2, 20]), { ...L.LIGHT_DEFAULTS, range: 5 });
  try {
    const master = [[-0.5, 0, -0.5], [0.5, 1, 0.5]]; // (a master's box, near the origin)
    assert.deepEqual(L.lightsOn(mesh(...master, { instances: true })).map((n) => n.name), ["Lamp"], "instances");
    assert.deepEqual(L.lightsOn(mesh(...master, { thin: true })).map((n) => n.name), ["Lamp"], "thin instances");
    assert.deepEqual(L.lightsOn(mesh(...master, { enabled: false })).map((n) => n.name), ["Lamp"], "a hidden master");
    assert.deepEqual(L.lightsOn(mesh(...master)), [], "a single mesh 20 u away is out of its reach");
    assert.deepEqual(L.lightsOn(mesh([19, 0, 19], [21, 1, 21])).map((n) => n.name), ["Lamp"], "a single mesh under it");
  } finally { lamp.remove(); }
});

test("a shadowed Spot: its map of the casters within reach only, every other frame; switched off it keeps its map, not drawn (the second review of 2026-12-03)", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pk-lights-sh-")); made.push(dir);
  const file = path.join(dir, "sh.mjs");
  const entry = `
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import "@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent";
import { addLight, setLightShadowHost, shadowCount, LIGHT_DEFAULTS } from "${path.join(KIT, "src/scene/lights.ts")}";
export function run() {
  const engine = new NullEngine(); Object.defineProperty(engine, "webGLVersion", { get: () => 2 }); // (the spots' shadows are WebGL 2's)
  const scene = new Scene(engine); new FreeCamera("c", new Vector3(0, 5, -10), scene);
  const near = CreateBox("near", { size: 1 }, scene); near.position.set(0, 0, 0);
  const far = CreateBox("far", { size: 1 }, scene); far.position.set(50, 0, 0);
  setLightShadowHost(scene, () => [near, far]);
  const node = new TransformNode("Spot", scene); node.position.set(0, 4, 0); node.rotation.x = Math.PI / 2;
  const def = { ...LIGHT_DEFAULTS, kind: "spot", range: 8, shadows: "hard" }, lamp = addLight(node, def);
  scene.render(); scene.render();
  const gen = () => scene.lights.find((l) => l.name.startsWith("pk-spotshadow"))?.getShadowGenerator()?.getShadowMap();
  // the map's draws counted over six frames, not only its rate read back (the final review since 0.5.36: the rate set every
  // frame restarted Babylon's count, and the map was drawn every frame though it read 2)
  let draws = 0; gen()?.onBeforeRenderObservable.add(() => { draws++; });
  const frames = () => { draws = 0; for (let i = 0; i < 6; i++) scene.render(); return draws; };
  const on = { count: shadowCount(), list: (gen()?.renderList ?? []).map((m) => m.name), rate: gen()?.refreshRate, draws: frames() };
  lamp.set({ ...def, on: false }); scene.render();
  const off = { count: shadowCount(), rate: gen()?.refreshRate, draws: frames() };
  return { on, off };
}`;
  await esbuild.build({ stdin: { contents: entry, resolveDir: KIT, loader: "ts" }, bundle: true, format: "esm", platform: "node", outfile: file, nodePaths, logLevel: "error" });
  const r = (await import(file)).run();
  assert.equal(r.on.count, 1);
  assert.deepEqual(r.on.list, ["near"], "only the caster within its reach");
  assert.equal(r.on.rate, 2, "drawn every other frame");
  assert.equal(r.off.count, 1, "switched off, its map kept (no toon shader compiled again)");
  assert.equal(r.off.rate, 0, "and not drawn again");
  assert.equal(r.on.draws, 3, "lit: drawn every other frame, 3 of 6");
  assert.equal(r.off.draws, 0, "unlit: not drawn at all");
});
