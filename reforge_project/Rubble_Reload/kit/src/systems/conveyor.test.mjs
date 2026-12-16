// conveyor.test.mjs — D-230 Q4: the conveyor's and the rail's motion (systems/conveyor.ts), on the notes directors gave
// most often: items too close or overlapping, items jumping, the belt running on while its end is full, the hand-off at
// the end. usage: node --test kit/src/systems/conveyor.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { createRequire } from "node:module";

const KIT = path.resolve(import.meta.dirname, "../..");
const esbuild = createRequire(path.join(KIT, "package.json"))("esbuild");
const out = esbuild.buildSync({ entryPoints: [path.join(import.meta.dirname, "conveyor.ts")], bundle: true, format: "esm", write: false, platform: "node" });
const { Path, Belt, Rider, railPoints } = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString("base64")}`);

const L = new Path([{ x: 0, y: 0, z: 0 }, { x: 4, y: 0, z: 0 }, { x: 4, y: 0, z: 3 }]); // 4 then 3: 7 long, a corner

test("a path through a corner: its length, a point on each run, the direction there", () => {
  assert.equal(L.length, 7);
  assert.deepEqual(L.at(2).p, { x: 2, y: 0, z: 0 });
  assert.deepEqual(L.at(5).p, { x: 4, y: 0, z: 1 });
  assert.deepEqual(L.at(5).dir, { x: 0, y: 0, z: 1 });
  assert.deepEqual(L.at(99).p, { x: 4, y: 0, z: 3 });
});

test("items enter only a spacing apart and never close up while they ride", () => {
  const b = new Belt(L, 2, 1);
  assert.equal(b.put("a"), true);
  assert.equal(b.put("b"), false); // the first has not moved a spacing on yet
  b.step(0.5, () => false);
  assert.equal(b.put("b"), true);
  for (let k = 0; k < 40; k++) { b.step(0.1, () => false); for (let i = 1; i < b.items.length; i++) assert.ok(b.items[i - 1].s - b.items[i].s >= 1 - 1e-9); }
});

test("a full end holds the first item and the rest back up a spacing apart; room at the end hands them on in order", () => {
  const b = new Belt(L, 2, 1);
  for (const k of ["a", "b", "c"]) { b.put(k); b.step(0.5, () => false); }
  for (let k = 0; k < 50; k++) assert.deepEqual(b.step(0.1, () => false), []);
  assert.deepEqual(b.items.map((x) => x.s), [7, 6, 5]);
  // room at the end: the first goes at once, the next once it has ridden its spacing to the end (never a jump)
  assert.deepEqual(b.step(0.1, () => true), ["a"]);
  assert.deepEqual(b.items.map((x) => Math.round(x.s * 10) / 10), [6.2, 5.2]);
  const got = [];
  for (let k = 0; k < 5; k++) got.push(...b.step(0.1, () => true));
  assert.deepEqual(got, ["b"]);
  assert.deepEqual(b.items.map((x) => x.item), ["c"]);
});

test("a capacity caps the items riding at once", () => {
  const b = new Belt(L, 100, 0.1, 2);
  b.put("a"); b.step(0.01, () => false); b.put("b"); b.step(0.01, () => false);
  assert.equal(b.put("c"), false);
});

test("a rider waits at the start, goes to the end, waits, and comes back; a loop starts over", () => {
  const r = new Rider(L, 7, 1);
  assert.equal(r.step(0.5).arrived, null); // still waiting
  r.step(0.6); // leaves
  const end = r.step(1);
  assert.equal(end.arrived, "end");
  assert.deepEqual(end.at, { x: 4, y: 0, z: 3 });
  r.step(1.1); const back = r.step(1);
  assert.equal(back.arrived, "start");
  const loop = new Rider(L, 7, 0, true);
  loop.step(0.01); assert.equal(loop.step(1).arrived, "end"); assert.equal(loop.s, 0);
});

test("a looping rail drives back to its start along the path, never jumps (the final review of 2026-12-07)", () => {
  const open = [{ x: 0, y: 0, z: 0 }, { x: 4, y: 0, z: 0 }, { x: 4, y: 0, z: 3 }];
  assert.equal(railPoints(open, true).length, 4); // closed back to the start
  assert.deepEqual(railPoints(open, true).at(-1), open[0]);
  assert.equal(railPoints(open, false).length, 3); // there and back: as drawn
  assert.equal(railPoints([...open, { x: 0, y: 0, z: 0 }], true).length, 4); // already closed: as drawn
  const r = new Rider(new Path(railPoints(open, true)), 12, 0, true);
  let far = 0;
  for (let k = 0; k < 20; k++) { const before = r.path.at(r.s).p, s = r.step(0.05); far = Math.max(far, Math.hypot(s.at.x - before.x, s.at.z - before.z)); }
  assert.ok(far < 0.7, `the cart moved ${far} u in one step`);
});

test("a spacing raised while items ride never moves one backwards (the review of 2026-12-07): the ones behind wait", () => {
  const b = new Belt(L, 2, 0.5);
  for (let k = 0; k < 4; k++) { b.put(k); b.step(0.3, () => false); }
  const before = b.items.map((x) => x.s);
  b.spacing = 2;
  b.step(0.1, () => false);
  b.items.forEach((x, i) => assert.ok(x.s >= before[i] - 1e-9, `item ${i} went from ${before[i]} to ${x.s}`));
});
