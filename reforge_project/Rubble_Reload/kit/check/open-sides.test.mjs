// open-sides.test.mjs — the open-back check on small layouts and hand-made .glb files (A-S6a-10): it stops when it read
// no model, fails an open back in the first frame and one hidden at the start (judged as it appears), and an open
// segment end that no next segment meets; it frames the game's own camera (render.camera.euler, config sizes).
// usage: node --test kit/check/open-sides.test.mjs
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

// every temp folder this file makes is removed when its tests end (tests clean up this Mac, D-146)
const made = [];
const mkTemp = (prefix) => { const d = fs.mkdtempSync(prefix); made.push(d); return d; };
after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });

const CHECK = path.join(import.meta.dirname, "open-sides.mjs");

/** a .glb of named meshes, each a 2 × 2 quad standing in x/y: "front" faces +z only, "both" faces +z and -z */
function glb(meshes) {
  const pos = new Float32Array([-1, 0, 0, 1, 0, 0, 1, 2, 0, -1, 2, 0]);
  const idx = { front: [0, 1, 2, 0, 2, 3], both: [0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2] };
  const chunks = [Buffer.from(pos.buffer)], views = [{ buffer: 0, byteOffset: 0, byteLength: 48 }], accessors = [{ bufferView: 0, componentType: 5126, count: 4, type: "VEC3", min: [-1, 0, 0], max: [1, 2, 0] }];
  let off = 48;
  const j = { asset: { version: "2.0" }, nodes: [], meshes: [], accessors, bufferViews: views, buffers: [] };
  for (const [name, kind] of Object.entries(meshes)) {
    const b = Buffer.from(new Uint16Array(idx[kind]).buffer), pad = Buffer.alloc((4 - (b.length % 4)) % 4);
    views.push({ buffer: 0, byteOffset: off, byteLength: b.length }); chunks.push(b, pad); off += b.length + pad.length;
    accessors.push({ bufferView: views.length - 1, componentType: 5123, count: idx[kind].length, type: "SCALAR" });
    j.meshes.push({ primitives: [{ attributes: { POSITION: 0 }, indices: accessors.length - 1 }] });
    j.nodes.push({ name, mesh: j.meshes.length - 1 });
  }
  j.buffers.push({ byteLength: off });
  let js = Buffer.from(JSON.stringify(j)); js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
  const bin = Buffer.concat(chunks), head = Buffer.alloc(12), jh = Buffer.alloc(8), bh = Buffer.alloc(8);
  head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + js.length + 8 + bin.length, 8);
  jh.writeUInt32LE(js.length, 0); jh.writeUInt32LE(0x4e4f534a, 4); bh.writeUInt32LE(bin.length, 0); bh.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([head, jh, js, bh, bin]);
}

/** a project folder: the layout's nodes after the player, the game camera at 45° / 45°, sizes 14 / 10 */
function run(nodes, { models = { Wall: "front", Fence: "both" }, noModels = false, layout = {} } = {}) {
  const d = mkTemp(path.join(os.tmpdir(), "pk-open-sides-"));
  fs.mkdirSync(path.join(d, "assets/models"), { recursive: true });
  if (!noModels) fs.writeFileSync(path.join(d, "assets/models/rocks.glb"), glb(models));
  fs.writeFileSync(path.join(d, "assets/config.json"), JSON.stringify({ portraitDistance: 14, landscapeDistance: 10 }));
  fs.writeFileSync(path.join(d, "assets/layout.json"), JSON.stringify({ render: { camera: { euler: [45, 45, 0] } }, nodes: [{ path: "Player" }, { path: "Player/CameraTarget", parent: "Player" }, ...nodes], ...layout }));
  const r = spawnSync("node", [CHECK, "--json", "out.json"], { cwd: d, encoding: "utf8" });
  let json = null;
  try { json = JSON.parse(fs.readFileSync(path.join(d, "out.json"), "utf8")); } catch { /* none written */ }
  return { code: r.status, out: r.stdout + r.stderr, json };
}

test("no model read: it cannot check, and says so (Codex's 0 meshes from 0 .glb said ok)", () => {
  const r = run([{ path: "Wall", mesh: "Wall" }], { noModels: true });
  assert.equal(r.code, 2, r.out);
  assert.match(r.out, /cannot check/);
});

// REQ-25 (Luke, 2026-11-26): a 2D playable, or one with no model of its own, could never run the check
test("a layout that places no model of its own (sprites, Plane, Cube, characters): nothing to check, a pass said as such", () => {
  const r = run([{ path: "Bg", sprite: "bg" }, { path: "Ground", mesh: "Plane" }, { path: "Box", mesh: "Cube" }, { path: "Hero", mesh: "Hero", rig: "Hero" }], { noModels: true });
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /\[open-sides\] ok: nothing one-sided to check/);
  assert.deepEqual({ models: r.json.models, fails: r.json.fails, rows: r.json.rows }, { models: 0, fails: 0, rows: [] });
});

test("a placed model in no .glb: it cannot check", () => {
  const r = run([{ path: "Wall", mesh: "Wall" }, { path: "Rock", mesh: "Boulder" }]);
  assert.equal(r.code, 2, r.out);
  assert.match(r.out, /Boulder/);
});

test("the game's camera: its euler and the config's sizes, centred on the object it follows", () => {
  const r = run([{ path: "Wall", mesh: "Wall", pos: [0, 0, 40], rot: [0, 1, 0, 0] }]);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /euler 45, 45, 0, following Player\/CameraTarget/);
  assert.deepEqual(r.json.views.map((v) => v.size), [14, 10]);
});

test("an open back facing the camera in the first frame fails", () => {
  const r = run([{ path: "Wall", mesh: "Wall" }]);
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /FAIL {2}Wall .*open back -z/);
});

test("turned so its open back faces away, the back is no longer seen", () => {
  // turned 180° about y: the open back faces +z, away from the camera (its open ends are judged on their own)
  const r = run([{ path: "Wall", mesh: "Wall", rot: [0, 1, 0, 0] }]);
  assert.deepEqual(r.json.rows.find((x) => x.path === "Wall").seen, []);
  assert.doesNotMatch(r.out, /open back/);
});

test("hidden at the start, it is judged as it appears: still a fail", () => {
  const r = run([{ path: "Reward", active: false }, { path: "Reward/Wall", parent: "Reward", mesh: "Wall" }]);
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /when it appears/);
});

test("a segment's open end needs the next segment: a lone end facing the camera fails, a joined one does not", () => {
  // two back-to-back quads open on ±x, laid end to end along x: A's -x end meets B's +x end; B's -x end is left open
  const r = run([{ path: "A", mesh: "Fence", pos: [0, 0, 0] }, { path: "B", mesh: "Fence", pos: [-2, 0, 0] }]);
  const row = (p) => r.json.rows.find((x) => x.path === p);
  assert.deepEqual(row("A").openEnds, []);
  assert.deepEqual(row("B").openEnds, ["-x"]);
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /open end -x/);
});

// the review of 2026-11-27: a model placed through a prefab instance (the editor's prefabs, a Unity scene's) was never
// read, so a cliff turned the wrong way inside one passed unseen
test("a model inside a prefab instance is checked: its open back fails; the instance's turn, or its variant's, puts it away", () => {
  const prefabs = { Cliff: [{ path: "Wall", parent: "", mesh: "Wall" }] };
  const open = run([{ path: "Cliffs", prefab: "Cliff" }], { layout: { prefabs } });
  assert.equal(open.code, 1, open.out);
  assert.match(open.out, /FAIL {2}Cliffs\/Wall .*open back -z/);
  // the instance's own override turns the wall 180° about y: its back faces away
  const turned = run([{ path: "Cliffs", prefab: "Cliff", overrides: { Wall: { rot: [0, 1, 0, 0] } } }], { layout: { prefabs } });
  assert.deepEqual(turned.json.rows.find((x) => x.path === "Cliffs/Wall").seen, []);
  // a variant that turns it, placed by its id
  const variant = run([{ path: "Cliffs", prefab: "Cliff Turned" }], { layout: { prefabs, prefabVariants: { "Cliff Turned": { base: "Cliff", overrides: { Wall: { rot: [0, 1, 0, 0] } } } } } });
  assert.deepEqual(variant.json.rows.find((x) => x.path === "Cliffs/Wall").seen, []);
});

