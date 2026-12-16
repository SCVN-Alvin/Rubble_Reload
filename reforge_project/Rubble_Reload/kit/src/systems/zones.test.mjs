// zones.test.mjs — a wall a playable's own code makes without a layer (the review of 2026-12-03 of Tyler's batch-2026-12-01:
// Obb's `layer` made required broke such code at a kit update): it counts as the Wall layer's, so the Layer Collision
// Matrix treats it as before. usage: node --test kit/src/systems/zones.test.mjs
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pk-zones-")); made.push(dir);
  const file = path.join(dir, "zones.mjs");
  await esbuild.build({ stdin: { contents: `export { Zones } from "${path.join(KIT, "src/systems/zones.ts")}";`, resolveDir: KIT, loader: "ts" }, bundle: true, format: "esm", platform: "node", outfile: file, nodePaths, logLevel: "error" });
  B = await import(file);
});

test("a wall without a layer is the Wall layer's for the Layer Collision Matrix", () => {
  // layers 8 and 6 (the Wall layer) do not meet
  const zones = new B.Zones({ zones: [], nodes: [], render: { physics: { ignore: [[8, 6]] } } });
  zones.walls.push({ cx: 0, cz: 5, hx: 3, hz: 0.5, cos: 1, sin: 0, path: "Barricade", enabled: true }); // (a project's own, no layer)
  assert.ok(zones.rayWall(0, 0, 0, 1, 10), "the player (no layer given) is stopped");
  assert.ok(zones.rayWall(0, 0, 0, 1, 10, 0), "a body on Default is stopped");
  assert.equal(zones.rayWall(0, 0, 0, 1, 10, 8), null, "a body on layer 8 passes, as through any Wall-layer wall");
});

test("a Capsule Collider: a wall only on the Wall layer and on nothing that moves; a trigger only when Is Trigger (the review of 2026-12-03)", () => {
  const cap = (path, layer, trigger = false) => ({ path, type: "capsule", layer, trigger, enabled: true, active: true, pos: [0, 0, 0], rot: [0, 0, 0, 1], scl: [1, 1, 1], center: [0, 1, 0], radius: 0.4, height: 2, direction: 1, bounds: { min: [-0.4, 0, -0.4], max: [0.4, 2, 0.4] } });
  const zones = new B.Zones({ nodes: [{ path: "Guard", components: [{ type: "Patrol" }] }, { path: "Guard/Body" }, { path: "Post" }, { path: "Npc" }, { path: "Bell" }],
    zones: [cap("Guard/Body", 6), cap("Post", 6), cap("Npc", 0), cap("Bell", 0, true)] });
  assert.deepEqual(zones.walls.map((w) => w.path), ["Post"], "a still post on the Wall layer is a wall; the patrolling guard's capsule is not");
  assert.deepEqual([...zones.triggers.keys()], ["Bell"], "only the Is Trigger capsule is a trigger zone");
});

// Box and Capsule Collider heights (Tyler 2026-12-04, after the Mesh Collider's): each wall keeps the heights it spans, from
// its transform (its stored bounds can be empty: the arena's capsules); a mover passing its span (feet plus a step, to its
// headroom) passes one wholly below or above it; passing none, every wall stands at any height
const box = (path, pos, size, rot = [0, 0, 0, 1], center = [0, 0, 0]) => ({ path, type: "box", layer: 6, trigger: false, enabled: true, active: true, pos, rot, scl: [1, 1, 1], center, size, bounds: { min: [0, 0, 0], max: [0, 0, 0] } });
const WALK = { lo: 0.45, hi: 1.8 }; // (feet at 0: a step of 0.45, a headroom of 1.8)

test("a Box Collider keeps its heights: a curb stepped over, a beam walked under, a wall in between stops; a jump clears a low wall", () => {
  const zones = new B.Zones({ nodes: [], zones: [box("Curb", [0, 0.15, 5], [4, 0.3, 1]), box("Beam", [10, 2.6, 5], [4, 0.6, 1]), box("Wall", [20, 0.5, 5], [4, 1, 1])] });
  assert.deepEqual(zones.walls.map((w) => [w.path, +w.y0.toFixed(3) + 0, +w.y1.toFixed(3) + 0]), [["Curb", 0, 0.3], ["Beam", 2.3, 2.9], ["Wall", 0, 1]]);
  for (const x of [0, 10, 20]) assert.ok(zones.rayWall(x, 0, 0, 1, 10), `no span: x ${x} stopped at any height`);
  assert.equal(zones.rayWall(0, 0, 0, 1, 10, undefined, WALK), null, "the curb: under the step");
  assert.equal(zones.rayWall(10, 0, 0, 1, 10, undefined, WALK), null, "the beam: over the head");
  assert.ok(zones.rayWall(20, 0, 0, 1, 10, undefined, WALK), "the 1 u wall stops a walker");
  assert.equal(zones.rayWall(20, 0, 0, 1, 10, undefined, { lo: 1.2, hi: 3 }), null, "and is jumped over (feet at 0.75)");
});

test("a turned Box Collider's heights as it truly stands; its centre counts; a game's own wall stands at any height", () => {
  const s = Math.SQRT1_2;
  // a 4 u tall slab laid down (turned 90° about X): 0.3 u high; a box whose centre lifts it 2 u
  const zones = new B.Zones({ nodes: [], zones: [box("Slab", [0, 0.15, 5], [4, 4, 0.3], [s, 0, 0, s]), box("Sign", [10, 0, 5], [4, 0.5, 1], [0, 0, 0, 1], [0, 2.25, 0])] });
  assert.deepEqual(zones.walls.map((w) => [w.path, +w.y0.toFixed(3) + 0, +w.y1.toFixed(3) + 0]), [["Slab", 0, 0.3], ["Sign", 2, 2.5]]);
  assert.equal(zones.rayWall(0, 0, 0, 1, 10, undefined, WALK), null);
  assert.equal(zones.rayWall(10, 0, 0, 1, 10, undefined, WALK), null);
  zones.addWall("Barricade", 30, 5, 2, 0.5);
  assert.ok(zones.rayWall(30, 0, 0, 1, 10, undefined, { lo: 5, hi: 6 }), "addWall: at any height");
});

test("a Capsule Collider keeps its heights: a post stops, a log lying low is stepped over, a higher one is not", () => {
  const cap = (path, pos, radius, height, direction) => ({ path, type: "capsule", layer: 6, trigger: false, enabled: true, active: true, pos, rot: [0, 0, 0, 1], scl: [1, 1, 1], center: [0, 0, 0], radius, height, direction, bounds: { min: [0, 0, 0], max: [0, 0, 0] } });
  const zones = new B.Zones({ nodes: [], zones: [cap("Post", [0, 1.5, 5], 0.3, 3, 1), cap("Twig", [10, 0.2, 5], 0.2, 4, 0), cap("Log", [20, 0.4, 5], 0.4, 4, 0)] });
  assert.deepEqual(zones.walls.map((w) => [w.path, +w.y0.toFixed(3) + 0, +w.y1.toFixed(3) + 0]), [["Post", 0, 3], ["Twig", 0, 0.4], ["Log", 0, 0.8]]);
  assert.ok(zones.rayWall(0, 0, 0, 1, 10, undefined, WALK), "the post");
  assert.equal(zones.rayWall(10, 0, 0, 1, 10, undefined, WALK), null, "the twig: under the step");
  assert.ok(zones.rayWall(20, 0, 0, 1, 10, undefined, WALK), "the log: over the step");
});
