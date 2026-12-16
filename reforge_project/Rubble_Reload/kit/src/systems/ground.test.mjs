// ground.test.mjs — walking on what is drawn (systems/ground.ts, 2026-11-30 (review) of Tyler's batch): something passing
// over the mover (a bill flying to the player, an item, a shot) is never stood on, so the player no longer bounces at every
// payment; a block between a step and head height stops it; a bridge over its head lets it pass; a wall taller than the
// head still stops it; a low step is climbed. The Ground runs against a stand-in scene whose ray picks are exact against
// boxes (Babylon's NullEngine picks bounding volumes, not triangles). usage: node --test kit/src/systems/ground.test.mjs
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pk-ground-")); made.push(dir);
  const file = path.join(dir, "ground.mjs");
  const entry = `export { Vector3 } from "@babylonjs/core/Maths/math.vector";\nexport { Ground } from "${path.join(KIT, "src/systems/ground.ts")}";\nexport { Zones } from "${path.join(KIT, "src/systems/zones.ts")}";\nexport { clipMove } from "${path.join(KIT, "src/systems/mover.ts")}";`;
  await esbuild.build({ stdin: { contents: entry, resolveDir: KIT, loader: "ts" }, bundle: true, format: "esm", platform: "node", outfile: file, nodePaths, logLevel: "error" });
  B = await import(file);
});

/** a stand-in scene: boxes { min: [x, y, z], max: [x, y, z] } and a floor (top at 0); a ray straight down meets a box's top
 * when it starts above it, and nothing when it starts inside one (its sides are parallel to the ray), as triangles would */
const scene = (boxes) => {
  const all = [{ min: [-20, -1, -20], max: [20, 0, 20] }, ...boxes].map((b, i) => ({ ...b, name: "b" + i, isEnabled: () => true, isVisible: true, skeleton: null, getTotalVertices: () => 24, getBoundingInfo: () => ({ boundingBox: { minimumWorld: { y: b.min[1] } } }) }));
  return {
    getFrameId: () => 1,
    pickWithRay(ray, pred) {
      const { x, y, z } = ray.origin; let best = null;
      for (const m of all) {
        if (!pred(m) || x < m.min[0] || x > m.max[0] || z < m.min[2] || z > m.max[2] || y < m.max[1]) continue; // outside, or starts inside / below its top
        const d = y - m.max[1]; if (d <= ray.length && (!best || d < best.distance)) best = { hit: true, distance: d, pickedPoint: { y: m.max[1] }, pickedMesh: m };
      }
      return best ?? { hit: false };
    },
  };
};
const box = (cx, cy, cz, w, h, d) => ({ min: [cx - w / 2, cy - h / 2, cz - d / 2], max: [cx + w / 2, cy + h / 2, cz + d / 2] });

test("a bill flying over the player is never stood on: the player stays on the floor", () => {
  const g = new B.Ground(scene([box(0, 1.1, 0, 0.3, 0.1, 0.3)])), pos = new B.Vector3(0, 0, 0);
  for (let f = 0; f < 5; f++) g.follow(pos, 0, 0, 1 / 30);
  assert.equal(pos.y, 0);
});

test("a block between a step and head height stops the step; a bridge over the head lets it pass; a low step is climbed", () => {
  const g = new B.Ground(scene([box(2, 0.5, 0, 1, 1, 1), box(-2, 3, 0, 1, 0.2, 1), box(0, 0.15, 2, 1, 0.3, 1)]));
  const wall = new B.Vector3(2, 0, 0); assert.equal(g.follow(wall, 1, 0, 1 / 30, 0), true); assert.equal(wall.x, 1);
  const under = new B.Vector3(-2, 0, 0); assert.equal(g.follow(under, -1, 0, 1 / 30, 0), false); assert.equal(under.x, -2); assert.equal(under.y, 0);
  const step = new B.Vector3(0, 0, 2); g.follow(step, 0, 1, 1 / 30, 0); assert.ok(Math.abs(step.y - 0.3) < 1e-4);
});

test("a wall taller than the head still stops the step", () => {
  const g = new B.Ground(scene([box(3, 2.5, 0, 1, 5, 1)])), p = new B.Vector3(3, 0, 0);
  assert.equal(g.follow(p, 2, 0, 1 / 30, 0), true); assert.equal(p.x, 2);
});

test("Step Smoothing: up three 0.3 u stairs the shown height glides (no frame's rise more than a fifth of a riser) and still ends on the top; the true height decides what it climbs", () => {
  const stairs = [box(0, 0.15, 1.25, 2, 0.3, 0.5), box(0, 0.3, 1.75, 2, 0.6, 0.5), box(0, 0.45, 2.75, 2, 0.9, 1.5)];
  const g = new B.Ground(scene(stairs), { stepSmooth: 0.08 }), p = new B.Vector3(0, 0, 0);
  let most = 0, lowest = Infinity;
  for (let f = 0; f < 90; f++) {
    const fz = p.z, y0 = p.y; p.z = Math.min(3, p.z + 3 / 60);
    g.follow(p, 0, fz, 1 / 60, 0);
    most = Math.max(most, p.y - y0); if (p.z > 1.6 && p.z < 2) lowest = Math.min(lowest, p.y);
  }
  assert.ok(most < 0.06, `a frame's rise ${most}`);
  assert.ok(Math.abs(p.y - 0.9) < 0.005, `on the top: ${p.y}`);
  assert.ok(lowest < 0.6 && lowest > 0.25, `shown below the second stair's top while it eases: ${lowest}`);
  // moved by something else (a teleport): shown as it is, nothing left to ease
  p.set(0, 0, -5); g.follow(p, 0, -5, 1 / 60, 0); assert.equal(p.y, 0);
});

/** a stand-in scene of the floor and ramps rising toward +z from z0 (`k` u up a unit, as wide as x0…x1, up to z1, flat
 * from `cap` up if it has one): a ray
 * down meets a ramp's slope where it starts above it, with the slope's normal, as Babylon's pick gives (getNormal) */
const slopes = (ramps) => ({
  getFrameId: () => 1,
  pickWithRay(ray, pred) {
    const { x, y, z } = ray.origin; let best = null;
    const mesh = (name) => ({ name, isEnabled: () => true, isVisible: true, skeleton: null, getTotalVertices: () => 24, getBoundingInfo: () => ({ boundingBox: { minimumWorld: { y: 0 } } }) });
    const consider = (top, n, name) => { const m = mesh(name); if (!pred(m) || y < top) return; const d = y - top; if (d <= ray.length && (!best || d < best.distance)) best = { hit: true, distance: d, pickedPoint: { y: top }, pickedMesh: m, getNormal: () => new B.Vector3(n[0], n[1], n[2]).normalize() }; };
    consider(0, [0, 1, 0], "floor");
    // (`cap`: the ramp a wedge, flat on top at that height)
    for (const r of ramps) if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) { const h = r.k * (z - r.z0); if (r.cap !== undefined && h >= r.cap) consider(r.cap, [0, 1, 0], "top"); else consider(h, [0, 1, -r.k], "ramp"); }
    return best ?? { hit: false };
  },
});

test("Slope Limit (Unity's, 45° by default): a 30° ramp is climbed, a 60° one is not; across the steep one it walks; down it, free", () => {
  const gentle = { x0: -1, x1: 1, z0: 1, z1: 5, k: Math.tan(Math.PI / 6) }, steep = { x0: 3, x1: 5, z0: 1, z1: 5, k: Math.tan(Math.PI / 3) };
  const g = new B.Ground(slopes([gentle, steep]), { maxStep: 0.45 });
  const walk = (p, dx, dz, frames) => { for (let f = 0; f < frames; f++) { const fx = p.x, fz = p.z; p.x += dx; p.z += dz; g.follow(p, fx, fz, 1 / 30, 0); } return p; };
  const up30 = walk(new B.Vector3(0, 0, 0), 0, 0.2, 15);
  assert.ok(up30.z > 2.9 && Math.abs(up30.y - gentle.k * (up30.z - 1)) < 1e-3, `up the 30° ramp: ${up30}`);
  const up60 = walk(new B.Vector3(4, 0, 0), 0, 0.2, 15);
  assert.ok(up60.z <= 1.01 && up60.y < 0.05, `stopped at the foot of the 60° ramp: ${up60}`);
  // standing on the steep slope (put there): straight up stays, across moves along its contour, down follows it
  const on = new B.Vector3(4, steep.k * 1, 2), a = walk(on.clone(), 0, 0.1, 5);
  assert.ok(Math.abs(a.z - 2) < 1e-6, `straight up: stays (${a})`);
  const b = walk(on.clone(), 0.1, 0.05, 5);
  assert.ok(Math.abs(b.x - 4.5) < 1e-6 && Math.abs(b.z - 2) < 1e-6, `across and a little up: only across (${b})`);
  const c = walk(on.clone(), 0, -0.1, 3);
  assert.ok(c.z < 1.75 && c.y < steep.k * 0.75 + 1e-3, `down it: free (${c})`);
  g.slopeLimit = 90; const any = walk(new B.Vector3(4, 0, 0), 0, 0.2, 10);
  assert.ok(any.z > 1.5, `Slope Limit 90: any slope a step at a time (${any})`);
});

test("Step Offset before Slope Limit (Unity's): a 60° wedge no taller than a step is climbed; a taller one is not", () => {
  const k = Math.tan(Math.PI / 3), low = { x0: -1, x1: 1, z0: 1, z1: 5, k, cap: 0.3 }, high = { x0: 3, x1: 5, z0: 1, z1: 5, k, cap: 0.6 };
  const g = new B.Ground(slopes([low, high]), { maxStep: 0.45 });
  const walk = (p, frames) => { for (let f = 0; f < frames; f++) { const fz = p.z; p.z += 0.1; g.follow(p, p.x, fz, 1 / 30, 0); } return p; };
  const a = walk(new B.Vector3(0, 0, 0.5), 15);
  assert.ok(a.z > 1.9 && Math.abs(a.y - 0.3) < 1e-3, `onto the 0.3 u wedge: ${a}`);
  const b = walk(new B.Vector3(4, 0, 0.5), 15);
  assert.ok(b.z < 1.1 && b.y < 0.2, `stopped at the 0.6 u one: ${b}`);
});

test("a Rigidbody's top (others) is a platform: jumped onto and stood on, walked off; a pushable one is walked into, one it cannot push stops it (Tyler 2026-12-04)", () => {
  // a 1 u crate at x 3 (its footprint 2.5…3.5), drawn nowhere (a Rigidbody's meshes are not ground)
  const crate = { top: 1, bottom: 0, covers: (x, z) => Math.abs(x - 3) <= 0.5 && Math.abs(z) <= 0.5 };
  let solid = false;
  const g = new B.Ground(scene([]), { maxStep: 0.45 });
  g.others = { topAt: (x, z, below) => (crate.covers(x, z) && crate.top <= below ? crate.top : -Infinity), solidAt: (x, z) => (solid && crate.covers(x, z) ? crate : null) };
  // walked into from the side (a pushable one: the bodies push it away; the ground does not climb it)
  const side = new B.Vector3(2.6, 0, 0); g.follow(side, 2.4, 0, 1 / 30, 0);
  assert.equal(side.y, 0, "not climbed: its top is more than a step up");
  // jumped onto: up at 9 u/s (1.35 u) moving on at 3 u/s, landing on its top
  const p = new B.Vector3(1.6, 0, 0); assert.ok(g.jump(9));
  let landed = false;
  for (let f = 0; f < 40 && !landed; f++) { const x0 = p.x; p.x = Math.min(3, p.x + 0.1); g.follow(p, x0, 0, 1 / 30, 0); landed = g.grounded && p.y > 0.5; }
  assert.ok(landed && Math.abs(p.y - 1) < 1e-6, `stands on its top (${p.y})`);
  for (let f = 0; f < 5; f++) g.follow(p, p.x, 0, 1 / 30, 0);
  assert.equal(p.y, 1, "stays on it");
  // walked off its edge: falls to the floor
  for (let f = 0; f < 40; f++) { const x0 = p.x; p.x += 0.1; g.follow(p, x0, 0, 1 / 30, 0); }
  assert.equal(p.y, 0);
  // one it cannot push (Kinematic, not Pushable): a block
  solid = true;
  const w = new B.Vector3(2.6, 0, 0); assert.equal(g.follow(w, 2.4, 0, 1 / 30, 0), true); assert.equal(w.x, 2.4);
});

test("a moving body carries what stands on it: a sliding platform, a lift (no Step Smoothing lag); not a mover in the air (Tyler 2026-12-04)", () => {
  // a 2 u platform, its top at `top`, its middle at (px, 0); a handle as BodyWorld.bodyAt gives
  const plat = { px: 0, top: 1 };
  const covers = (x, z) => Math.abs(x - plat.px) <= 1 && Math.abs(z) <= 1;
  const others = { topAt: (x, z, below) => (covers(x, z) && plat.top <= below ? plat.top : -Infinity), bodyAt: (x, z, y) => (covers(x, z) && Math.abs(plat.top - y) < 0.02 ? { ref: plat, at: () => ({ x: plat.px, y: plat.top - 0.5, z: 0 }) } : null) };
  const g = new B.Ground(scene([]), { stepSmooth: 0.08 }); g.others = others;
  const p = new B.Vector3(0.2, 1, 0);
  g.follow(p, 0.2, 0, 1 / 30, 0); assert.equal(p.y, 1, "stands on it");
  // it slides 3 u toward +x over 30 steps: the player, not walking, goes with it
  for (let f = 0; f < 30; f++) { plat.px += 0.1; g.follow(p, p.x, p.z, 1 / 30, 0); }
  assert.ok(Math.abs(p.x - 3.2) < 1e-6 && p.y === 1, `carried to ${p.x}, ${p.y}`);
  // walking on it while it moves: both add up
  for (let f = 0; f < 10; f++) { plat.px += 0.1; const x0 = p.x; p.x += 0.05; g.follow(p, x0, p.z, 1 / 30, 0); }
  assert.ok(Math.abs(p.x - (3.2 + 1 + 0.5)) < 1e-6, `${p.x}`);
  // a lift: up 0.05 a step (more than Step Smoothing would ease), the player shown on its top every step
  for (let f = 0; f < 20; f++) { plat.top += 0.05; g.follow(p, p.x, p.z, 1 / 30, 0); assert.ok(Math.abs(p.y - plat.top) < 1e-6, `step ${f}: ${p.y} on ${plat.top}`); }
  // in the air (a jump): not carried
  assert.ok(g.jump(5)); const x1 = p.x; plat.px += 0.5; g.follow(p, p.x, p.z, 1 / 30, 0);
  assert.equal(p.x, x1, "a jump leaves it");
});

test("carried into a block: stopped by it, as a walk is (scraped off the platform)", () => {
  // a wide platform (top 1) sliding toward +x under a drawn block at x 2.5…3.5 standing over it; the player stands still
  const plat = { px: 0 };
  const covers = (x, z) => Math.abs(x - plat.px) <= 5 && Math.abs(z) <= 5;
  const g = new B.Ground(scene([box(3, 1.5, 0, 1, 3, 20)]));
  g.others = { topAt: (x, z, below) => (covers(x, z) && 1 <= below ? 1 : -Infinity), bodyAt: (x, z, y) => (covers(x, z) && Math.abs(1 - y) < 0.02 ? { ref: plat, at: () => ({ x: plat.px, y: 0.5, z: 0 }) } : null) };
  const p = new B.Vector3(1.5, 1, 0); g.follow(p, 1.5, 0, 1 / 30, 0);
  for (let f = 0; f < 20; f++) { plat.px += 0.1; g.follow(p, p.x, p.z, 1 / 30, 0); }
  assert.ok(p.x < 2.5 && p.x > 2.2, `stopped at the block (${p.x}), not carried into it`);
  assert.equal(p.y, 1, "still on the platform");
});

test("carried toward a Wall-layer wall: stopped where a walk stops, the part along it kept (clipCarry, the mover's rays; Tyler 2026-12-04)", () => {
  // a wall box on the Wall layer, x 5…6, long in z; a platform (top 1) sliding +x and +z
  const zones = new B.Zones({ nodes: [], zones: [{ path: "Wall", type: "box", layer: 6, trigger: false, enabled: true, active: true, pos: [5.5, 1, 0], rot: [0, 0, 0, 1], scl: [1, 1, 1], center: [0, 0, 0], size: [1, 2, 40], bounds: { min: [5, 0, -20], max: [6, 2, 20] } }] });
  const SHAPE = { reach: 0.4, side: 0.3 };
  const run = (clip, vx, vz) => {
    const plat = { px: 0, pz: 0 };
    const covers = (x, z) => Math.abs(x - plat.px) <= 10 && Math.abs(z - plat.pz) <= 10;
    const g = new B.Ground(scene([]));
    g.others = { topAt: (x, z, below) => (covers(x, z) && 1 <= below ? 1 : -Infinity), bodyAt: (x, z, y) => (covers(x, z) && Math.abs(1 - y) < 0.02 ? { ref: plat, at: () => ({ x: plat.px, y: 0.5, z: plat.pz }) } : null) };
    if (clip) g.clipCarry = (p, dx, dz) => { B.clipMove(p, dx, dz, zones, { ...SHAPE, span: g.span(p) }); };
    const p = new B.Vector3(3, 1, 0); g.follow(p, 3, 0, 1 / 30, 0);
    for (let f = 0; f < 40; f++) { plat.px += vx; plat.pz += vz; g.follow(p, p.x, p.z, 1 / 30, 0); }
    return p;
  };
  const straight = run(true, 0.1, 0);
  assert.ok(Math.abs(straight.x - (5 - 0.5 - 0.4)) < 1e-6, `stopped a walk's distance from the wall (${straight.x})`);
  const slant = run(true, 0.1, 0.1);
  // (slanting in, the rays measure along the way it moves, as a walk's do: it stops a little nearer than head-on)
  assert.ok(slant.x >= 4.1 - 1e-6 && slant.x < 4.5 && Math.abs(slant.z - 4) < 1e-6, `scraped along it, all its z kept: ${slant.x}, ${slant.z}`);
  assert.ok(run(false, 0.1, 0).x > 6, "without clipCarry: carried through it");
  // a wall wholly under the step over its feet (a kerb on the platform's level): carried over it
  const low = new B.Zones({ nodes: [], zones: [{ path: "Kerb", type: "box", layer: 6, trigger: false, enabled: true, active: true, pos: [5.5, 1.1, 0], rot: [0, 0, 0, 1], scl: [1, 1, 1], center: [0, 0, 0], size: [1, 0.2, 40], bounds: { min: [5, 1, -20], max: [6, 1.2, 20] } }] });
  const p = new B.Vector3(3, 1, 0), q = new B.Vector3(3, 1, 0);
  B.clipMove(p, 4, 0, low, { ...SHAPE, span: { lo: 1.45, hi: 2.8 } }); assert.equal(p.x, 7, "under the step: passed");
  B.clipMove(q, 4, 0, low, SHAPE); assert.ok(q.x < 5, "no span: stopped at any height");
});
