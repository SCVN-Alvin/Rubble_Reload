// meshcollider.test.mjs — Unity's Mesh Collider in the kit's ground-plane movement (systems/meshcollider.ts, zones.ts;
// Tyler 2026-12-04): an L-shaped object's steep faces seen from above are its walls (a box's four sides, not its top), so
// the mover passes through the L's notch, where a Box Collider round it would stop it, and stops at its sides; Convex is
// the outline's hull (the notch closed); a Mesh Collider read before the World (no shape) falls back to its bounds' box;
// one off the Wall layer is an area by its bounds; with the mover's heights (Ground's span) a low wall is jumped over, a
// curb stepped over and a bridge walked under; a ball, a Rigidbody and a walker pass under a bridge with a Ground, and a
// walker goes into an L's notch. NullEngine meshes. usage: node --test kit/src/systems/meshcollider.test.mjs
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pk-meshcol-")); made.push(dir);
  const file = path.join(dir, "meshcol.mjs");
  const entry = [
    `export { Vector3 } from "@babylonjs/core/Maths/math.vector";`,
    `export { NullEngine } from "@babylonjs/core/Engines/nullEngine";`,
    `export { Scene } from "@babylonjs/core/scene";`,
    `export { TransformNode } from "@babylonjs/core/Meshes/transformNode";`,
    `export { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";`,
    `export { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";`,
    `export { meshColliderShape, convexHull } from "${path.join(KIT, "src/systems/meshcollider.ts")}";`,
    `export { Zones, meshShapes } from "${path.join(KIT, "src/systems/zones.ts")}";`,
    `export { moveOnGround } from "${path.join(KIT, "src/systems/mover.ts")}";`,
    `export { Ground } from "${path.join(KIT, "src/systems/ground.ts")}";`,
    `export { Ball } from "${path.join(KIT, "src/systems/ball.ts")}";`,
    `export { BodyWorld, BODY_DEFAULTS } from "${path.join(KIT, "src/systems/body.ts")}";`,
    `export { NavGrid } from "${path.join(KIT, "src/systems/navgrid.ts")}";`,
  ].join("\n");
  await esbuild.build({ stdin: { contents: entry, resolveDir: KIT, loader: "ts" }, bundle: true, format: "esm", platform: "node", outfile: file, nodePaths, logLevel: "error" });
  B = await import(file);
});

/** an L of two 1 u tall boxes under one object at the origin: an arm along x (0…4, z 0…1) and one along z (x 0…1, z 1…4);
 * its bounds 0…4 × 0…4, the notch (x 1…4, z 1…4) empty */
function lShape() {
  const scene = new B.Scene(new B.NullEngine());
  const root = new B.TransformNode("Wall L", scene);
  const a = B.CreateBox("a", { width: 4, height: 1, depth: 1 }, scene); a.parent = root; a.position.set(2, 0.5, 0.5);
  const b = B.CreateBox("b", { width: 1, height: 1, depth: 3 }, scene); b.parent = root; b.position.set(0.5, 0.5, 2.5);
  return { scene, root };
}
const zone = (o = {}) => ({ path: "Wall L", layer: 6, trigger: false, enabled: true, active: true, type: "mesh", pos: [0, 0, 0], rot: [0, 0, 0, 1], scl: [1, 1, 1], center: [2, 0.5, 2], size: [4, 1, 4], bounds: { min: [0, 0, 0], max: [4, 1, 4] }, ...o });
const layout = (z) => ({ zones: [z], nodes: [{ path: "Wall L" }], render: {} });

test("a box's four sides are its walls, its top and bottom not", () => {
  const scene = new B.Scene(new B.NullEngine()), box = B.CreateBox("b", { width: 2, height: 1, depth: 1 }, scene);
  const segs = B.meshColliderShape(box);
  assert.equal(segs.length / 6, 4, `segments: ${segs.length / 6}`);
  for (let i = 0; i < segs.length; i += 6) assert.deepEqual([segs[i + 4], segs[i + 5]], [-0.5, 0.5], "each side spans the box's height");
});

test("an L: through its notch the mover passes (a Box Collider round it would stop it); into its arm it stops at the side", () => {
  const { root } = lShape(), z = zone();
  B.meshShapes.set(z, B.meshColliderShape(root));
  const zones = new B.Zones(layout(z));
  assert.equal(zones.walls.length, 1); assert.ok(zones.walls[0].segs);
  // from (5, 3) going -x, through the notch, it meets the z arm's side at x = 1: 4 u away
  const through = zones.rayWall(5, 3, -1, 0, 10);
  assert.ok(through && Math.abs(through.dist - 4) < 1e-6 && Math.abs(through.nx - 1) < 1e-6, JSON.stringify(through));
  // from (3, 5) going -z: the x arm's top side at z = 1, 4 u away, its normal +z
  const down = zones.rayWall(3, 5, 0, -1, 10);
  assert.ok(down && Math.abs(down.dist - 4) < 1e-6 && Math.abs(down.nz - 1) < 1e-6, JSON.stringify(down));
  // the mover walks into the notch (where the bounds' box would have stopped it 1 u out)
  const p = new B.Vector3(3, 0, 6); for (let f = 0; f < 30; f++) B.moveOnGround(p, 0, -1, 6, 1 / 30, zones);
  assert.ok(p.z < 3 && p.z > 1, `in the notch: ${p}`);
  const box = new B.Zones(layout(zone({ type: "box" }))), q = new B.Vector3(3, 0, 6);
  for (let f = 0; f < 30; f++) B.moveOnGround(q, 0, -1, 6, 1 / 30, box);
  assert.ok(q.z > 4, `a Box Collider stops it outside: ${q}`);
});

test("Convex: the outline's hull (the L's notch closed by its diagonal)", () => {
  const { root } = lShape(), z = zone({ convex: true });
  const segs = B.meshColliderShape(root, { convex: true });
  B.meshShapes.set(z, segs);
  const zones = new B.Zones(layout(z));
  // the hull's corners (0,0) (4,0) (4,1) (1,4) (0,4): from (4, 4) going toward (0, 0) it meets the diagonal (4,1)–(1,4) at (2.5, 2.5)
  const d = Math.SQRT1_2, hit = zones.rayWall(4, 4, -d, -d, 10);
  assert.ok(hit && Math.abs(hit.dist - Math.hypot(1.5, 1.5)) < 1e-4, JSON.stringify(hit));
  assert.equal(segs.length / 6, 5);
  assert.deepEqual(B.convexHull([0, 0, 2, 0, 1, 1, 2, 2, 0, 2]), [0, 0, 2, 0, 2, 2, 0, 2]);
});

test("a round post (a cylinder) blocks round; no shape read: its bounds' box; off the Wall layer: an area by its bounds", () => {
  const scene = new B.Scene(new B.NullEngine()), post = B.CreateCylinder("post", { diameter: 2, height: 2, tessellation: 24 }, scene);
  post.position.set(0, 1, 0);
  const z = zone({ path: "post", center: [0, 0, 0], size: [2, 2, 2], bounds: { min: [-1, 0, -1], max: [1, 2, 1] } });
  B.meshShapes.set(z, B.meshColliderShape(post));
  const zones = new B.Zones({ zones: [z], nodes: [{ path: "post" }], render: {} });
  const d = Math.SQRT1_2, diag = zones.rayWall(3, 3, -d, -d, 10); // a box's corner would be at √2·(3 − 1) = 2.83 u
  assert.ok(diag && Math.abs(diag.dist - (Math.hypot(3, 3) - 1)) < 0.02, `round: ${diag?.dist}`);
  const z2 = zone({ path: "fallback" }), fb = new B.Zones({ zones: [z2], nodes: [{ path: "fallback" }], render: {} });
  assert.ok(!fb.walls[0].segs && Math.abs(fb.walls[0].hx - 2) < 1e-9, "no shape read: the bounds' box");
  const area = new B.Zones(layout(zone({ layer: 0 })));
  assert.equal(area.walls.length, 0); assert.ok(area.triggers.get("Wall L"), "an area by its bounds");
  assert.ok(area.overlaps("Wall L", 3, 3, 0.1), "(its bounds, the notch included)");
});

test("heights: a low wall stops the mover on the ground, not one jumping over it; a curb is stepped over; a bridge walked under", () => {
  const scene = new B.Scene(new B.NullEngine());
  const wall = B.CreateBox("low", { width: 4, height: 0.8, depth: 0.4 }, scene); wall.position.set(0, 0.4, 0); // 0…0.8 high, z −0.2…0.2
  const z = zone({ path: "low", center: [0, 0.4, 0], size: [4, 0.8, 0.4], bounds: { min: [-2, 0, -0.2], max: [2, 0.8, 0.2] } });
  B.meshShapes.set(z, B.meshColliderShape(wall));
  const zones = new B.Zones({ zones: [z], nodes: [{ path: "low" }], render: {} });
  const span = (feet) => ({ lo: feet + 0.45, hi: feet + 1.8 }); // Ground's: a 0.45 step, 1.8 headroom
  assert.ok(zones.rayWall(0, 2, 0, -1, 5, undefined, span(0)), "on the ground: stopped");
  assert.equal(zones.rayWall(0, 2, 0, -1, 5, undefined, span(0.4)), null, "feet 0.4 up (a jump): over it");
  assert.ok(zones.rayWall(0, 2, 0, -1, 5), "no span (no Ground): stopped at any height, as before");
  const p = new B.Vector3(0, 0.4, 2); for (let f = 0; f < 30; f++) B.moveOnGround(p, 0, -1, 6, 1 / 30, zones, { reach: 0, side: 0.15, span: span(p.y) });
  assert.ok(p.z < -1, `the mover jumping passes it: ${p}`);
  const q = new B.Vector3(0, 0, 2); for (let f = 0; f < 30; f++) B.moveOnGround(q, 0, -1, 6, 1 / 30, zones, { reach: 0, side: 0.15, span: span(q.y) });
  assert.ok(q.z > 0.2, `on the ground it stops: ${q}`);
  const curb = B.CreateBox("curb", { width: 4, height: 0.3, depth: 0.4 }, scene); curb.position.set(0, 0.15, 0);
  const bridge = B.CreateBox("bridge", { width: 4, height: 0.5, depth: 0.4 }, scene); bridge.position.set(0, 2.5, 0);
  for (const m of [curb, bridge]) {
    const zm = zone({ path: m.name }); B.meshShapes.set(zm, B.meshColliderShape(m));
    const zs = new B.Zones({ zones: [zm], nodes: [{ path: m.name }], render: {} });
    assert.equal(zs.rayWall(0, 2, 0, -1, 5, undefined, span(0)), null, `${m.name}: let through`);
  }
});

/** a bridge over the floor across x (−2…2), 2…2.5 u up at z −0.5…0.5, with a Mesh Collider on
 * the Wall layer; and, when `low`, a 1 u wall instead (0…1 up) */
function bridgeScene(low = false) {
  const scene = new B.Scene(new B.NullEngine());
  const h = low ? 1 : 0.5, y = low ? 0.5 : 2.25;
  const span = B.CreateBox("bridge", { width: 4, height: h, depth: 1 }, scene); span.position.y = y;
  const z = zone({ path: "bridge", center: [0, y, 0], size: [4, h, 1], bounds: { min: [-2, y - h / 2, -0.5], max: [2, y + h / 2, 0.5] } });
  B.meshShapes.set(z, B.meshColliderShape(span));
  const crate = zone({ path: "Crate", layer: 0, type: "box", center: [0, 0, 0], size: [1, 1, 1], bounds: { min: [-0.5, 0, 2.5], max: [0.5, 1, 3.5] } });
  // (a far edge wall: the walkers' grid spans the walls)
  const edge = { path: "edge", layer: 6, trigger: false, enabled: true, active: true, type: "box", pos: [0, 0, 8], rot: [0, 0, 0, 1], scl: [1, 1, 1], center: [0, 0, 0], size: [20, 1, 0.2], bounds: { min: [-10, 0, 7.9], max: [10, 1, 8.1] } };
  return { scene, zones: new B.Zones({ zones: [z, crate, edge], nodes: [{ path: "bridge" }, { path: "Crate" }, { path: "edge" }], render: {} }) };
}

test("under a bridge with a Mesh Collider: a ball and a Rigidbody roll on with a Ground (bounced without one); a walker's path goes straight under", () => {
  for (const withGround of [true, false]) {
    const { scene, zones } = bridgeScene(), ballNode = new B.TransformNode("ball", scene); ballNode.position.set(0, 0.5, 3);
    // (the ground a stand-in, the floor at 0 under it all, the bridge high over it: as Ground has them, its 0.45 step)
    const ground = withGround ? { maxStep: 0.45, heightAt: () => 0, blocked: () => false } : null;
    const ball = new B.Ball(ballNode, zones, ground, { radius: 0.5, friction: 0, roll: 0 }); ball.vel.set(0, 0, -6);
    for (let f = 0; f < 30; f++) ball.update(1 / 30);
    if (withGround) assert.ok(ballNode.position.z < -1.5, `the ball under it: ${ballNode.position}`);
    else assert.ok(ballNode.position.z > 0.4, `no Ground: bounced off it at any height (${ballNode.position})`);
    const crateNode = new B.TransformNode("Crate", scene); crateNode.position.set(0, 0.5, 3);
    const world = new B.BodyWorld(zones, ground), b = world.add(crateNode, { ...B.BODY_DEFAULTS, drag: 0 }, "Crate"); b.vel.set(0, 0, -6);
    for (let f = 0; f < 30; f++) world.step(1 / 30, []);
    if (withGround) assert.ok(b.c.z < -1.5, `the crate under it: ${b.c}`);
    else assert.ok(b.c.z > 0.4, `no Ground: the crate bounced (${b.c})`);
  }
  const grid = new B.NavGrid(bridgeScene().zones, 0.5, null, { step: 0.45, height: 1.8 });
  const under = grid.path(new B.Vector3(0, 0, 4), new B.Vector3(0, 0, -4), 0.3);
  assert.ok(under && under.length === 1, `straight under the bridge: ${JSON.stringify(under)}`);
  const wallGrid = new B.NavGrid(bridgeScene(true).zones, 0.5, null, { step: 0.45, height: 1.8 });
  const round = wallGrid.path(new B.Vector3(0, 0, 4), new B.Vector3(0, 0, -4), 0.3);
  assert.ok(round && round.length > 1 && round.some((p) => Math.abs(p.x) > 2), `round the 1 u wall's end: ${JSON.stringify(round)}`);
});

test("a walker sees a Mesh Collider by its faces: into the L's notch (its bounds' box would close it)", () => {
  const { root } = lShape(), z = zone(); B.meshShapes.set(z, B.meshColliderShape(root));
  const edge = { path: "edge", layer: 6, trigger: false, enabled: true, active: true, type: "box", pos: [0, 0, 8], rot: [0, 0, 0, 1], scl: [1, 1, 1], center: [0, 0, 0], size: [20, 1, 0.2], bounds: { min: [-10, 0, 7.9], max: [10, 1, 8.1] } };
  const grid = new B.NavGrid(new B.Zones({ zones: [z, edge], nodes: [{ path: "Wall L" }, { path: "edge" }], render: {} }), 0.25, null, { step: 0.45, height: 1.8 });
  const into = grid.path(new B.Vector3(3, 0, 6), new B.Vector3(3, 0, 2.5), 0.3);
  assert.ok(into && into.length === 1 && Math.abs(into[0].z - 2.5) < 0.3, `straight into the notch: ${JSON.stringify(into)}`);
});
