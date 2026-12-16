// scale.test.mjs — the two kinds of scale told apart: a size set in the scene (the same on all three axes, which should
// have been baked into the glb) against a stretch by axis (a piece pulled to fit, which is ordinary level work).
// usage: node --test kit/check/scale.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readScales, isUniform, isOne, report, causes } from "./scale.mjs";

const node = (path, scl, extra = {}) => ({ path, mesh: "Cube", ...extra, ...(scl ? { scl } : {}) });

test("a scale the same on all three axes is a size, and is reported", () => {
  const r = readScales({ nodes: [node("Map/Hero", [1.48, 1.48, 1.48], { rig: true })] });
  assert.equal(r.sized.length, 1);
  assert.equal(r.stretched.length, 0);
  assert.equal(r.sized[0].name, "Hero");
  assert.equal(r.sized[0].rig, true);
  // what to do about it: the model made 1/1.48 of its size, then scl back to one
  assert.ok(Math.abs(r.sized[0].factor - 1 / 1.48) < 1e-4);
});

test("a scale that differs by axis is a stretch, and does not fail the check", () => {
  const r = readScales({ nodes: [node("Map/Wall", [1, 1.3, 1]), node("Map/Floor", [1.014, 1.3, 1])] });
  assert.equal(r.sized.length, 0);
  assert.equal(r.stretched.length, 2);
});

test("objects already at one are not reported at all", () => {
  const r = readScales({ nodes: [node("Map/A", [1, 1, 1]), node("Map/B", null), node("Map/C", [1.0004, 1, 0.9997])] });
  assert.equal(r.sized.length, 0);
  assert.equal(r.stretched.length, 0);
  assert.equal(r.drawn, 3);
});

test("only objects that draw something are looked at", () => {
  const r = readScales({ nodes: [{ path: "Map/Group", scl: [2, 2, 2] }, node("Map/Rock", [2, 2, 2])] });
  assert.equal(r.drawn, 1);           // the group draws nothing: it is a place to hang things, not a model
  assert.equal(r.sized.length, 1);
  assert.equal(r.sized[0].name, "Rock");
});

test("a group that draws nothing still resizes what hangs under it (003's driver)", () => {
  // the shape 003 has: the character's own scl reads 1, 1, 1 and a group two steps above it carries the 1.2
  const r = readScales({ nodes: [
    { path: "Player", scl: [1, 1, 1] },
    { path: "Player/Driver", parent: "Player", scl: [1.2, 1.2, 1.2] },
    { path: "Player/Driver/Hero", parent: "Player/Driver", mesh: "Hero", rig: true, scl: [1, 1, 1] },
  ] });
  assert.equal(r.sized.length, 1);
  assert.equal(r.sized[0].name, "Hero");
  assert.ok(Math.abs(r.sized[0].scl[0] - 1.2) < 1e-6);
  const text = report(r, "x.json").join("\n");
  assert.match(text, /Driver \(a group above it\)/);   // it says where the size was set, not only that it is wrong
});

test("a stretch above and a stretch below do not add up to a size", () => {
  const r = readScales({ nodes: [
    { path: "Map", scl: [1, 1.3, 1] },
    { path: "Map/Wall", parent: "Map", mesh: "Cube", scl: [1.2, 1, 1] },
  ] });
  assert.equal(r.sized.length, 0);
  assert.equal(r.stretched.length, 1);
});

test("a layout with nothing in it reads clean", () => {
  const r = readScales({ nodes: [] });
  assert.deepEqual([r.drawn, r.sized.length, r.stretched.length], [0, 0, 0]);
  assert.ok(report(r, "x.json").join(" ").includes("every model carries its own size"));
});

test("the two tests the sorting rests on", () => {
  assert.ok(isUniform([2, 2, 2]) && !isUniform([2, 2, 1]));
  assert.ok(isOne([1, 1, 1]) && !isOne([1, 1, 1.5]));
});

test("the report names the object, its scale and the factor to bake", () => {
  const r = readScales({ nodes: [node("Map/Props/Crate", [2, 2, 2])] });
  const text = report(r, "assets/layout.json").join("\n");
  assert.match(text, /Crate/);
  assert.match(text, /Crate 2, 2, 2/);                    // what sets the size, and to what
  assert.match(text, /scale the model by 2 in Blender/);  // and what to do about it
});

test("one group that resizes six boxes is one thing to fix, not six", () => {
  const kids = ["D", "L", "R", "F", "B", "T"].map((k) => (
    { path: `Map/Crate/Box_${k}`, parent: "Map/Crate", mesh: `Box_${k}` }));
  const r = readScales({ nodes: [{ path: "Map/Crate", scl: [0.717, 0.717, 0.717] }, ...kids] });
  assert.equal(r.sized.length, 6);
  const cs = causes(r.sized);
  assert.equal(cs.length, 1);                       // one cause
  assert.equal(cs[0].objects.length, 6);            // six objects under it
  assert.match(report(r, "x.json").join("\n"), /from 1 place\(s\)/);
});
