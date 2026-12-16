// draftmerge.test.mjs — the three-way merge that puts kept edits back (keep-unsaved, 2026-11-22), and the cases Codex's
// audit of SK found it lost: an object the director edited and the agent deleted, and the other way round.
import { test } from "node:test";
import assert from "node:assert/strict";
import { merge3 } from "./draftmerge.ts";

const crate = (x) => ({ path: "Map/Crate", t: [x, 0, 0] });
const tree = { path: "Map/Tree", t: [5, 0, 0] };

test("edited by the director, deleted by the agent: kept, and said as a conflict", () => {
  const r = merge3({ nodes: [crate(0), tree] }, { nodes: [crate(2), tree] }, { nodes: [tree] });
  assert.deepEqual(r.value.nodes.map((n) => n.path).sort(), ["Map/Crate", "Map/Tree"]);
  assert.deepEqual(r.value.nodes.find((n) => n.path === "Map/Crate").t, [2, 0, 0]);
  assert.equal(r.conflicts.length, 1);
});
test("deleted by the director, edited by the agent: gone (the director's wins), and said as a conflict", () => {
  const r = merge3({ nodes: [crate(0), tree] }, { nodes: [tree] }, { nodes: [crate(3), tree] });
  assert.deepEqual(r.value.nodes.map((n) => n.path), ["Map/Tree"]);
  assert.equal(r.conflicts.length, 1);
});
test("untouched by the director, deleted by the agent: gone, no conflict", () => {
  const r = merge3({ nodes: [crate(0), tree] }, { nodes: [crate(0), tree] }, { nodes: [tree] });
  assert.deepEqual(r.value.nodes.map((n) => n.path), ["Map/Tree"]);
  assert.deepEqual(r.conflicts, []);
});
test("a node only the director added lands after the one before it; one only the agent added stays", () => {
  const lamp = { path: "Map/Lamp", t: [1, 0, 0] }, rock = { path: "Map/Rock", t: [9, 0, 0] };
  const r = merge3({ nodes: [crate(0), tree] }, { nodes: [crate(0), lamp, tree] }, { nodes: [crate(0), tree, rock] });
  assert.deepEqual(r.value.nodes.map((n) => n.path), ["Map/Crate", "Map/Lamp", "Map/Tree", "Map/Rock"]);
  assert.deepEqual(r.conflicts, []);
});
test("an object's keys: the director's edit of one the agent removed is kept as a conflict", () => {
  const r = merge3({ a: 1, b: 1 }, { a: 1, b: 2 }, { a: 1 });
  assert.deepEqual(r.value, { a: 1, b: 2 });
  assert.equal(r.conflicts.length, 1);
});
test("objects moved on both sides (grouped under GameObject kept, under Toys in the file): once, where the file has them", () => {
  const ball = (path, parent, x) => ({ path, parent, pos: [x, 0, 0], rot: [0, 0, 0, 1], scl: [1, 1, 1], prefab: "Ball" });
  const g = (path) => ({ path, parent: null, pos: [5, 0, 0], rot: [0, 0, 0, 1], scl: [1, 1, 1] });
  const base = { nodes: [tree, ball("Ball", null, 6), ball("Ball (1)", null, 4)], zones: [{ path: "Ball", size: [1, 1, 1] }] };
  const ours = { nodes: [tree, g("GameObject"), ball("GameObject/Ball", "GameObject", 1), ball("GameObject/Ball (1)", "GameObject", -1)], zones: [{ path: "GameObject/Ball", size: [1, 1, 1] }] };
  const theirs = { nodes: [tree, g("Toys"), ball("Toys/Ball", "Toys", 1), ball("Toys/Ball (1)", "Toys", -1)], zones: [{ path: "Toys/Ball", size: [1, 1, 1] }] };
  const r = merge3(base, ours, theirs);
  assert.deepEqual(r.value.nodes.map((n) => n.path), ["Map/Tree", "Toys", "Toys/Ball", "Toys/Ball (1)"]);
  assert.deepEqual(r.value.zones.map((z) => z.path), ["Toys/Ball"]);
  assert.equal(r.conflicts.length, 2);
});
test("an object moved on both sides that the kept edits also changed: once, the change kept, at the file's place", () => {
  const box = (path, parent, extra = {}) => ({ path, parent, pos: [0, 0, 0], rot: [0, 0, 0, 1], scl: [1, 1, 1], mesh: "Box", ...extra });
  const base = { nodes: [box("Box", null), box("Box/Lid", "Box")] };
  const ours = { nodes: [{ path: "A", parent: null, pos: [0, 0, 0], rot: [0, 0, 0, 1], scl: [1, 1, 1] }, box("A/Box", "A"), box("A/Box/Lid", "A/Box", { active: false })] };
  const theirs = { nodes: [{ path: "B", parent: null, pos: [2, 0, 0], rot: [0, 0, 0, 1], scl: [1, 1, 1] }, box("B/Box", "B", { pos: [-2, 0, 0] }), box("B/Box/Lid", "B/Box")] };
  const r = merge3(base, ours, theirs);
  assert.deepEqual(r.value.nodes.map((n) => n.path), ["B", "B/Box", "B/Box/Lid"]);
  assert.deepEqual(r.value.nodes.find((n) => n.path === "B/Box").pos, [-2, 0, 0]);
  assert.equal(r.value.nodes.find((n) => n.path === "B/Box/Lid").active, false);
});
