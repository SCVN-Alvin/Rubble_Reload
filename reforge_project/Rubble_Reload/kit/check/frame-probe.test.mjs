// frame-probe.test.mjs — D-230 Q3: the checks a director should never have to make, on numbers built to look like the
// deep dive's weak covers (sheets of stills taken for a frame, an empty grey plane), a frame repeated side by side, and
// boxes (a floating crate, a fence through a counter, a sign on the ground).
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { PROBE, contact, flatShare, sheetLike, sheetReason, tiled } from "./frame-probe.mjs";

test("calibrated on the packs' 1,287 stills (the review of 2026-12-07): rows alike across a frame, or pillars cutting it, are no sheet", () => {
  const soft = (x, y) => [128 + 90 * Math.sin(x / 7 + y / 6), 128 + 90 * Math.sin(x / 9 - y / 6), 128 + 90 * Math.cos(x / 8 + y / 7)].map(Math.round);
  // a sky-to-ground gradient running across: the thirds alike, the middle too
  assert.equal(sheetReason(grid(96, 54, (x, y) => [40 + y * 3, 120 + y, 200 - y * 2])), null);
  // four hard pillars through a frame on a light ground: cuts, but no dark board round them
  const pillars = (x, y) => (x % 24 < 3 ? [30, 30, 30] : [200, 190, 160]);
  assert.equal(sheetReason(grid(96, 54, pillars)), null);
  // the same panels on a dark board are a sheet
  assert.equal(sheetReason(grid(96, 54, (x, y) => (y < 4 || y > 49 || x < 2 || x > 93 ? [22, 25, 29] : x % 24 < 2 ? [22, 25, 29] : soft(x, y)))) !== null, true);
});

test("a sheet of stills is a sheet: panels on a board with gutters, or the same busy panel at both ends; one frame is not", () => {
  const soft = (x, y) => [128 + 90 * Math.sin(x / 7 + y / 6), 128 + 90 * Math.sin(x / 9 - y / 6), 128 + 90 * Math.cos(x / 8 + y / 7)].map(Math.round);
  // a dark board holding two panels with a gutter between (Suzy 018's cover)
  assert.equal(sheetLike(grid(96, 54, (x, y) => (y < 6 || y > 49 || x < 3 || (x >= 45 && x <= 50) || x > 92 ? [24, 24, 26] : soft(x % 48, y)))), true);
  // portrait | landscape | portrait laid side by side with no gutter (Smash Down 014's cover)
  assert.equal(sheetLike(grid(96, 54, (x, y) => (x < 25 || x > 70 ? soft(x < 25 ? x : x - 71, y) : y > 30 ? [250, 250, 250] : [40, 140, 200]))), true);
  // one frame: a game picture across, and a portrait board between two plain skies (Dragon Burst's landscape)
  assert.equal(sheetLike(grid(96, 54, soft)), false);
  assert.equal(sheetLike(grid(96, 54, (x, y) => (x < 30 || x > 65 ? [120, 180, 230] : soft(x, y)))), false);
});

/** a w × h grid drawn by f(x, y) → [r, g, b] */
const grid = (w, h, f) => Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => f(x, y)));
/** a busy picture: colours that change across it */
const scene = (x, y) => [(x * 37 + y * 11) % 256, (x * 13 + y * 29) % 256, (x * 7 + y * 53) % 256];

test("a frame that shows the same picture three times side by side is tiled; one picture across is not", () => {
  assert.equal(tiled(grid(48, 27, (x, y) => scene(x % 16, y))), true);
  assert.equal(tiled(grid(48, 27, scene)), false);
});

test("two halves alike are tiled too; a flat frame is never 'tiled' (it is flat)", () => {
  assert.equal(tiled(grid(48, 27, (x, y) => scene(x % 24, y))), true);
  assert.equal(tiled(grid(48, 27, () => [128, 128, 128])), false);
});

test("the share of the most common colour: an empty grey plane is almost all one colour", () => {
  assert.ok(flatShare(grid(27, 48, (x, y) => (y > 40 && x < 4 ? [200, 30, 30] : [120, 124, 128]))) > 0.9);
  assert.ok(flatShare(grid(27, 48, scene)) < 0.2);
});

test("an object above what is under it floats; one standing on it does not; nothing under it is not judged", () => {
  const r = contact([
    { name: "crate", min: [0, 0.6, 0], max: [1, 1.6, 1], ground: 0 },
    { name: "counter", min: [3, 0, 0], max: [5, 1, 1], ground: 0 },
    { name: "stacked", min: [3, 1, 0], max: [4, 1.5, 1], ground: 1 },
    { name: "off map", min: [9, 3, 9], max: [10, 4, 10], ground: null },
  ]);
  assert.deepEqual(r.floating, [{ name: "crate", gap: 0.6 }]);
});

test("solid objects inside each other overlap; a flat floor under them never does", () => {
  const r = contact([
    { name: "floor", min: [-10, -0.1, -10], max: [10, 0, 10], ground: null },
    { name: "counter", min: [0, 0, 0], max: [2, 1, 1], ground: 0 },
    { name: "fence", min: [0.5, 0, 0], max: [1.5, 1.2, 0.8], ground: 0 },
    { name: "tree", min: [5, 0, 5], max: [6, 3, 6], ground: 0 },
    { name: "bush", min: [5.9, 0, 5.9], max: [7, 1, 7], ground: 0 },
  ]);
  assert.deepEqual(r.overlaps.map((o) => [o.a, o.b]), [["counter", "fence"]]);
});

test("the page side is one expression that compiles", () => {
  assert.doesNotThrow(() => new vm.Script(`const f = ${PROBE};`));
});
