// navgrid.test.mjs — the walkers' obstacles from the drawn meshes (systems/navgrid.ts meshObstacles, the 2026-12-01 review
// of Tyler's batch-2026-11-30): a steep triangle blocks along its own footprint, cell by cell (a diagonal wall no longer
// blocks the whole square round it); a ramp or a platform's top a walker can walk on (under 45°) blocks nothing; the band
// is judged from the walkers' floor (where the first path starts), so walls on a raised floor still block there.
// usage: node --test kit/src/systems/navgrid.test.mjs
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pk-navgrid-")); made.push(dir);
  const file = path.join(dir, "navgrid.mjs");
  const entry = `export { Vector3 } from "@babylonjs/core/Maths/math.vector";\nexport { NavGrid, meshObstacles } from "${path.join(KIT, "src/systems/navgrid.ts")}";`;
  await esbuild.build({ stdin: { contents: entry, resolveDir: KIT, loader: "ts" }, bundle: true, format: "esm", platform: "node", outfile: file, nodePaths, logLevel: "error" });
  B = await import(file);
});

/** a stand-in mesh: its triangles in world space (an identity world matrix) */
const mesh = (name, tris) => {
  const pos = tris.flat(2), idx = pos.map((_, i) => i).filter((i) => i < pos.length / 3);
  const ys = tris.flat().map((v) => v[1]);
  return { name, metadata: null, skeleton: null, isVisible: true, isEnabled: () => true, getTotalVertices: () => pos.length / 3,
    getVerticesData: () => Float32Array.from(pos), getIndices: () => idx,
    computeWorldMatrix: () => ({ m: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }),
    getBoundingInfo: () => ({ boundingBox: { minimumWorld: { y: Math.min(...ys) }, maximumWorld: { y: Math.max(...ys) } } }) };
};
/** an upright wall from (x0, z0) to (x1, z1), `y0` to `y1` high: two triangles */
const wall = (x0, z0, x1, z1, y0 = 0, y1 = 2) => [[[x0, y0, z0], [x1, y0, z1], [x1, y1, z1]], [[x0, y0, z0], [x1, y1, z1], [x0, y1, z0]]];
const scene = (...meshes) => ({ meshes });
const covers = (obs, x, z) => obs.some((o) => Math.abs(x - o.cx) <= o.hx + 1e-6 && Math.abs(z - o.cz) <= o.hz + 1e-6);

test("a diagonal wall blocks along its line, not the square round it", () => {
  const obs = B.meshObstacles(scene(mesh("diag", wall(0, 0, 10, 10))), () => false);
  assert.ok(obs.length > 0);
  assert.ok(covers(obs, 5, 5) && covers(obs, 2, 2) && covers(obs, 9, 9), "on its line");
  assert.ok(!covers(obs, 8, 2) && !covers(obs, 2, 8), "off its line, inside its bounding square");
});

test("a ramp and a platform's top are walked on: only the platform's sides block", () => {
  // a ramp from y 0 to 1.5 over 4 u (about 20°), a platform 1 u high: its top flat, its four sides upright
  const ramp = [[[0, 0, 0], [4, 1.5, 0], [4, 1.5, 2]], [[0, 0, 0], [4, 1.5, 2], [0, 0, 2]]];
  const top = [[[10, 1, 0], [14, 1, 0], [14, 1, 4]], [[10, 1, 0], [14, 1, 4], [10, 1, 4]]];
  const sides = [...wall(10, 0, 14, 0, 0, 1), ...wall(14, 0, 14, 4, 0, 1), ...wall(14, 4, 10, 4, 0, 1), ...wall(10, 4, 10, 0, 0, 1)];
  const obs = B.meshObstacles(scene(mesh("ramp", ramp), mesh("top", top), mesh("sides", sides)), () => false);
  assert.ok(!covers(obs, 2, 1), "the ramp is free");
  assert.ok(!covers(obs, 12, 2), "the platform's middle is free (its top is not a wall)");
  assert.ok(covers(obs, 10, 2) && covers(obs, 14, 2) && covers(obs, 12, 0), "its sides block");
});

test("the band is judged from the walkers' floor: walls on a raised floor block there", () => {
  const raised = mesh("raised", wall(0, 5, 10, 5, 3, 5)); // a wall standing on a floor at y 3
  assert.equal(B.meshObstacles(scene(raised), () => false).length, 0, "from a floor at 0 it is over every head");
  assert.ok(covers(B.meshObstacles(scene(raised), () => false, { floor: 3 }), 5, 5), "from its own floor it blocks");
  // NavGrid takes the floor from where the first path starts
  const zones = { walls: [{ cx: 0, cz: 0, hx: 10, hz: 0.1, cos: 1, sin: 0, path: "edge", enabled: true }, { cx: 0, cz: 10, hx: 10, hz: 0.1, cos: 1, sin: 0, path: "edge2", enabled: true }] };
  let asked = null;
  const grid = new B.NavGrid(zones, 0.5, (floor) => { asked = floor; return B.meshObstacles(scene(raised), () => false, { floor }); });
  const route = grid.path(new B.Vector3(5, 3, 2), new B.Vector3(5, 3, 8), 0.3); // (straight across is through the wall)
  assert.equal(asked, 3);
  assert.ok(route && route.length > 1, "a path round the wall, with a corner");
  assert.ok(route.some((p) => p.x < 0), "round its end at x 0");
  assert.ok(route.every((p) => !(p.x > -0.3 && p.x < 10.3 && Math.abs(p.z - 5) < 0.3)), "never through the wall");
});

test("a Box Collider in the walkers' band blocks a path; one under their step or over their heads does not (Tyler 2026-12-04)", () => {
  const edges = [{ cx: 5, cz: 0, hx: 10, hz: 0.1, cos: 1, sin: 0, path: "edge", enabled: true }, { cx: 5, cz: 10, hx: 10, hz: 0.1, cos: 1, sin: 0, path: "edge2", enabled: true }];
  const across = (y0, y1) => { // a box wall across the middle (x -1 to 9), a way round at either end
    const grid = new B.NavGrid({ walls: [...edges, { cx: 4, cz: 5, hx: 5, hz: 0.2, cos: 1, sin: 0, path: "wall", enabled: true, y0, y1 }] }, 0.5);
    return grid.path(new B.Vector3(2, 0, 2), new B.Vector3(2, 0, 8), 0.3);
  };
  const straight = (r) => r.length === 1 && Math.abs(r[0].x - 2) < 1e-6;
  assert.ok(straight(across(0, 0.3)), "the curb (0.3 u): straight across");
  assert.ok(straight(across(2.3, 3)), "the beam (2.3 u up): straight under");
  assert.ok(across(0, 1).length > 1, "the 1 u wall: round an end");
  assert.ok(across(undefined, undefined).length > 1, "no heights: at any height");
});

test("a path round a thin wall's end keeps the walker's radius off it all the way, not only at the cells' centres (MasterCat 2026-12-07)", () => {
  // a wall 0.24 u thick along z (x 0 to 0.24, z 0.66 to 6.74), the yard's edges round it; from beside it to well past it
  const thin = { cx: 0.12, cz: 3.7, hx: 0.12, hz: 3.04, cos: 1, sin: 0, path: "thin", enabled: true };
  const edges = [{ cx: 0, cz: -4, hx: 12, hz: 0.1, cos: 1, sin: 0, path: "s", enabled: true }, { cx: 0, cz: 10, hx: 12, hz: 0.1, cos: 1, sin: 0, path: "n", enabled: true },
    { cx: -12, cz: 3, hx: 0.1, hz: 7, cos: 1, sin: 0, path: "w", enabled: true }, { cx: 12, cz: 3, hx: 0.1, hz: 7, cos: 1, sin: 0, path: "e", enabled: true }];
  const grid = new B.NavGrid({ walls: [...edges, thin] }, 0.5), r = 0.4;
  const off = (x, z) => Math.hypot(Math.max(0, Math.abs(x - thin.cx) - thin.hx), Math.max(0, Math.abs(z - thin.cz) - thin.hz));
  for (const [from, to] of [[[-0.6, 1.75], [7, 1.74]], [[-0.6, 4], [7, 1.2]], [[7, 1.74], [-0.6, 1.75]]]) {
    const route = grid.path(new B.Vector3(from[0], 0, from[1]), new B.Vector3(to[0], 0, to[1]), r);
    assert.ok(route && route.length > 1, "round the end, with a corner");
    let at = from, worst = Infinity;
    for (const p of route) { for (let s = 1; s <= 40; s++) { const x = at[0] + ((p.x - at[0]) * s) / 40, z = at[1] + ((p.z - at[1]) * s) / 40; worst = Math.min(worst, off(x, z)); } at = [p.x, p.z]; }
    // (the first leg starts where the walker stands, maybe hugging the wall: judged from the first corner on)
    let w2 = Infinity; at = [route[0].x, route[0].z];
    for (const p of route.slice(1)) { for (let s = 1; s <= 40; s++) { const x = at[0] + ((p.x - at[0]) * s) / 40, z = at[1] + ((p.z - at[1]) * s) / 40; w2 = Math.min(w2, off(x, z)); } at = [p.x, p.z]; }
    assert.ok(w2 >= r - 0.13, `from ${from} to ${to}: a leg came ${w2.toFixed(2)} u from the wall (walker ${r})`);
  }
});
